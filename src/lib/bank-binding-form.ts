import { reactive, watch } from "vue";
import type { BankConfig, BankBeneficiary, createBankWithdrawalApi } from "@/api/bank-withdrawal-api";
import { ApiError, isAmbiguousOutcome, isApiRefusal } from "@/api/errors";
import { geoPolicyErrorKind, type GeoPolicyErrorKind } from "@/api/geo-policy-error";
import { isHttpReadRateLimit, isReadAuthorizationDenial, isTransientReadFailure } from "@/lib/remote-read-failure";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { remoteAccountScope } from "@/lib/remote-account-epoch";
import { requireCryptoUuid } from "@/lib/secure-command-id";
import { BANK_HOLDER_NAME_RE } from "@/lib/native-unicode-regex";
import { normalizeBankHolderDraft } from "@/lib/bank-directory";
import { userSelectedBankAvailable } from "@/lib/bank-withdrawal-state";
import { readAccountRow, writeAccountRow } from "@/store/account-scoped-storage";

type Recipient = { account: string; holder: string; bankCode: string };
type BindingApi = Pick<ReturnType<typeof createBankWithdrawalApi>, "config" | "configRetryNotBefore" | "bind" | "sendOtp">;
type BindBody = Parameters<BindingApi["bind"]>[0];
type Phase = "details" | "uncertain" | "saved";
type ConfigRead = "idle" | "ready" | "temporary" | "rateLimited" | "denied" | "failed";
type WithdrawalBlock = "inFlight" | "bankIntent";
/** Reference fields only, so no bank details leave page memory. */
type ReceiptReference = { beneficiaryNo: string | null; effectiveAt: string; nextChangeAt: string; savedAt: number; origin?: string };
const RECEIPT_TABLE = "nexgrid-bank-binding-receipt-accounts-v1";
// The binding may change elsewhere, so a receipt that never matches must not block the form forever.
const RECEIPT_TTL_MS = 24 * 60 * 60 * 1000;
export function validBankRecipient(draft: Recipient, config: BankConfig | null): boolean {
  const name = draft.holder.trim();
  if (!/^[0-9]{6,32}$/.test(draft.account.trim()) || name.length < 2 || name.length > 100) return false;
  return config?.bankSelection === "USER_SELECTED"
    ? /^[A-Z]+(?: [A-Z]+)*$/.test(name) && config.banks.some(bank => bank.code === draft.bankCode)
    : BANK_HOLDER_NAME_RE.test(name);
}
/** Account-only binding needs explicit server proof that bank routing is verified. */
export function directBankBindingAvailable(config: BankConfig | null): boolean {
  return config?.bankRoutingVerified === true && config.bankSelection === "ACCOUNT_ROUTED"
    && config.banks.length === 0 && config.payType === "BANKQR" && config.bankCodeRequired === false
    && config.bindingOtpRequired === !!config.beneficiary;
}
export function bankBindingAvailable(config: BankConfig | null): boolean {
  return directBankBindingAvailable(config) || userSelectedBankAvailable(config);
}
function sameBeneficiary(a: BankBeneficiary | null, b: BankBeneficiary): boolean {
  return !!a && a.bankCode === b.bankCode && a.maskedAccount === b.maskedAccount
    && a.beneficiaryNo === b.beneficiaryNo
    && a.effectiveAt === b.effectiveAt && a.nextChangeAt === b.nextChangeAt;
}

function matchesReceipt(a: BankBeneficiary | null, b: ReceiptReference): boolean {
  return !!a && (a.beneficiaryNo ?? null) === b.beneficiaryNo && a.effectiveAt === b.effectiveAt && a.nextChangeAt === b.nextChangeAt;
}

function withdrawalBlock(cause: unknown): WithdrawalBlock | null {
  if (isApiRefusal(cause, 409, "BANK_WITHDRAWAL_IN_FLIGHT")) return "inFlight";
  if (isApiRefusal(cause, 409, "BANK_WITHDRAWAL_UNRESOLVED_INTENT")) return "bankIntent";
  return null;
}

/** Recipient and change OTP stay in page memory only; ambiguous writes replay the exact request. */
export function createBankBindingForm(api: BindingApi, options: {
  identity: () => string;
  accountKey: () => string;
  origin: string;
  canAccess: () => boolean;
}) {
  const { identity, accountKey, origin, canAccess } = options;
  const state = reactive({
    config: null as BankConfig | null, configAsOf: 0, configRead: "idle" as ConfigRead,
    denial: null as GeoPolicyErrorKind | null, withdrawalBlock: null as WithdrawalBlock | null,
    account: "", holder: "", bankCode: "", busy: false, reading: false, hasReceipt: false,
    phase: "details" as Phase, error: "", code: "", challengeNo: "", otpExpiresAt: 0, resendAt: 0,
  });
  // The existing input is bound directly to the draft. Normalize before validation or review can read it.
  watch(() => state.holder, holder => {
    const normalized = normalizeBankHolderDraft(holder);
    if (holder !== normalized) state.holder = normalized;
  }, { flush: "sync" });
  let revision = 0;
  let pending: { body: BindBody; key: string } | null = null;
  let bindingReceipt: BankBeneficiary | null = null;
  let receiptReference: ReceiptReference | null = null;
  let checkedSavedReceipt = false;
  let configRead: Promise<boolean | undefined> | null = null;

  const configReadAllowed = () => canAccess() && protectedReadReady(accountKey());
  const beforeCutoff = () => Date.now() < api.configRetryNotBefore();
  const canUseConfig = () => configReadAllowed() && state.configRead === "ready"
    && !state.busy && !state.reading && !beforeCutoff();
  const canStartBinding = () => state.phase === "details" && canUseConfig()
    && state.withdrawalBlock === null && bankBindingAvailable(state.config)
    && state.config?.unresolvedIntent === null;
  const canContinue = () => canStartBinding()
    && (!state.config?.beneficiary || (!!state.challengeNo && /^[0-9]{6}$/.test(state.code) && state.otpExpiresAt > Date.now()))
    && validBankRecipient(state, state.config);
  const canSendOtp = () => canStartBinding() && !!state.config?.beneficiary && state.resendAt <= Date.now();
  const canRetry = () => state.phase === "uncertain" && !state.hasReceipt && pending !== null && canUseConfig();
  function selectBank(code: string) {
    if (state.phase !== "details" || state.busy || !userSelectedBankAvailable(state.config)
      || !state.config?.banks.some(bank => bank.code === code)) return;
    state.bankCode = code;
    state.error = "";
  }

  function scope() {
    const id = revision, owner = identity();
    const account = remoteAccountScope.snapshot();
    return () => id === revision && owner === identity() && remoteAccountScope.isCurrent(account);
  }
  function clearOtp() { state.code = ""; state.challengeNo = ""; state.otpExpiresAt = 0; }
  function clearDraft() {
    state.account = ""; state.holder = ""; state.bankCode = ""; clearOtp(); state.resendAt = 0;
    pending = null; bindingReceipt = null; receiptReference = null; state.hasReceipt = false;
  }
  function rememberReceipt(receipt: BankBeneficiary) {
    bindingReceipt = receipt;
    receiptReference = {
      beneficiaryNo: receipt.beneficiaryNo ?? null, effectiveAt: receipt.effectiveAt,
      nextChangeAt: receipt.nextChangeAt, savedAt: Date.now(), origin,
    };
    pending = null;
    state.hasReceipt = true;
    writeAccountRow(RECEIPT_TABLE, accountKey(), { receipt: receiptReference });
  }
  function forgetReceipt() { writeAccountRow(RECEIPT_TABLE, accountKey(), { receipt: null }); }
  function savedReceipt(): ReceiptReference | null {
    const saved = readAccountRow<{ receipt: ReceiptReference | null }>(RECEIPT_TABLE, accountKey())?.receipt ?? null;
    if (!saved) return null;
    if (Date.now() - saved.savedAt > RECEIPT_TTL_MS) { forgetReceipt(); return null; }
    if (!Number.isFinite(saved.savedAt) || typeof saved.effectiveAt !== "string" || typeof saved.nextChangeAt !== "string"
      || (saved.beneficiaryNo !== null && typeof saved.beneficiaryNo !== "string")) return null;
    if (saved.origin !== undefined) return saved.origin === origin ? saved : null;
    // The production build's API origin is fixed. Adopt an untagged reference once without extending its TTL.
    const adopted = { ...saved, origin };
    writeAccountRow(RECEIPT_TABLE, accountKey(), { receipt: adopted });
    return adopted;
  }
  function stopReading() {
    configRead = null;
    state.reading = false;
  }
  function reset() {
    revision++;
    stopReading();
    clearDraft();
    checkedSavedReceipt = false;
    state.config = null; state.configAsOf = 0; state.configRead = "idle"; state.denial = null;
    state.phase = "details"; state.busy = false; state.error = ""; state.withdrawalBlock = null;
  }
  function applyConfig(config: BankConfig) {
    state.config = config;
    state.configAsOf = Date.now();
    state.configRead = "ready";
    state.denial = null;
    // Until B175, a bank config cannot clear a cross-channel withdrawal refusal.
    if (state.withdrawalBlock === "bankIntent" && config.unresolvedIntent === null) state.withdrawalBlock = null;

    const receipt = receiptReference;
    if (!receipt) return;
    const matches = bindingReceipt ? sameBeneficiary(config.beneficiary, bindingReceipt) : matchesReceipt(config.beneficiary, receipt);
    if (!matches && Date.now() - receipt.savedAt <= RECEIPT_TTL_MS) return;
    forgetReceipt();
    clearDraft();
    state.phase = matches ? "saved" : "details";
    state.error = "";
  }
  function applyConfigFailure(cause: unknown) {
    if (isReadAuthorizationDenial(cause)) {
      state.configRead = "denied";
      state.denial = geoPolicyErrorKind(cause);
    } else if (state.configRead === "denied") {
      // A permitted probe can leave the owner frozen. Only a successful read restores permission.
      return;
    } else if (isHttpReadRateLimit(cause)) {
      state.configRead = "rateLimited";
      return;
    } else if (isTransientReadFailure(cause) || (cause instanceof ApiError && cause.status === 408)) {
      state.configRead = "temporary";
      return;
    } else {
      state.configRead = "failed";
    }
    state.config = null;
    state.configAsOf = 0;
  }
  function load(allowDenied = false): Promise<boolean | undefined> {
    if (!configReadAllowed() || state.busy || (state.configRead === "denied" && !allowDenied)) return Promise.resolve(undefined);
    if (configRead) return configRead;
    if (!checkedSavedReceipt) {
      checkedSavedReceipt = true;
      receiptReference = savedReceipt();
      if (receiptReference) { state.hasReceipt = true; state.phase = "uncertain"; }
    }
    if (beforeCutoff()) {
      if (state.configRead !== "denied") state.configRead = "rateLimited";
      return Promise.resolve(false);
    }
    const sameOwner = scope();
    const current = () => configRead === read && sameOwner() && configReadAllowed();
    const read: Promise<boolean | undefined> = Promise.resolve().then(async () => {
      if (!current()) return;
      try {
        const config = await api.config();
        if (!current()) return;
        applyConfig(config);
        return true;
      } catch (cause) {
        if (!current()) return;
        applyConfigFailure(cause);
        return false;
      }
    }).finally(() => { if (configRead === read) stopReading(); });
    configRead = read;
    state.reading = true;
    return read;
  }
  async function sendOtp() {
    if (!canSendOtp()) return;
    const current = scope(); state.busy = true; state.error = "";
    // An unknown delivery result must not invite immediate duplicate SMS sends.
    state.resendAt = Date.now() + 60000;
    try {
      const receipt = await api.sendOtp(); if (!current()) return;
      state.withdrawalBlock = null;
      state.code = "";
      state.challengeNo = receipt.challengeNo; state.otpExpiresAt = Date.now() + receipt.expiresInSeconds * 1000;
      state.resendAt = Date.now() + receipt.retryAfterSeconds * 1000;
    } catch (error) {
      if (!current()) return;
      const block = withdrawalBlock(error);
      if (block) state.withdrawalBlock = block;
      else {
        state.error = error instanceof Error && /BANK_CHANGE_OTP_(COOLDOWN|DAILY_LIMIT)/.test(error.message) ? "otpRateLimited" : "otpSend";
      }
    } finally { if (current()) state.busy = false; }
  }
  async function submit(accountRoutingConfirmed = false) {
    if (state.phase === "uncertain" ? !canRetry() : !accountRoutingConfirmed || !canContinue()) return false;
    if (!pending) {
      try {
        const userSelected = state.config?.bankSelection === "USER_SELECTED";
        pending = { body: { bankCode: userSelected ? state.bankCode : "", account: state.account.trim(), holder: state.holder.trim(),
          ...(!userSelected ? { accountRoutingConfirmed: true as const } : {}),
          ...(state.config?.beneficiary ? { challengeNo: state.challengeNo, code: state.code } : {}) },
          key: `bank-bind:${requireCryptoUuid()}` };
      } catch { state.error = "bind"; return false; }
    }
    const operation = pending, current = scope();
    state.busy = true; state.error = "";
    try {
      const receipt = await api.bind({ ...operation.body }, operation.key);
      if (!current()) return false;
      state.withdrawalBlock = null;
      rememberReceipt(receipt);
      state.phase = "uncertain";
      return true;
    } catch (error) {
      if (!current()) return false;
      const block = withdrawalBlock(error);
      if (block) state.withdrawalBlock = block;
      const invalidBank = isApiRefusal(error, 422, "BANK_CODE_INVALID");
      if (!block && !invalidBank && isAmbiguousOutcome(error)) state.phase = "uncertain";
      else {
        pending = null;
        state.phase = "details";
        if (block) return false;
        state.error = invalidBank ? "bankInvalid" : error instanceof Error && error.message === "BANK_CHANGE_OTP_INVALID" ? "otpInvalid" : "bind";
        if (state.error === "otpInvalid") state.code = "";
      }
      return false;
    } finally { if (current()) state.busy = false; }
  }
  return {
    state, load, stopReading, reset, configRetryNotBefore: api.configRetryNotBefore,
    canStartBinding, canContinue, canRetry, selectBank, canSendOtp, sendOtp, submit,
  };
}
