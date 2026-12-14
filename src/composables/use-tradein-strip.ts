import { computed, nextTick, onScopeDispose, reactive, ref, watch } from "vue";
import { formatAmount } from "@/lib/amount-display";
import { useT } from "@/i18n/use-t";
import { fmt } from "@/i18n/format";
import { deviceName } from "@/lib/device-copy";
import { isGiftTrialDevice } from "@/lib/device-slot-policy";
import { canControlDevice } from "@/lib/device-control-platform";
import { useApp } from "@/store/app";
import { useTradeinSheet } from "@/store/tradein-sheet";
import { PRODUCTS } from "@/mock/products";
import { computeTradeInCredit, getTradeinSourcePrice, TRADEIN_LADDER_RULES, DEFAULT_TRADEIN_CONFIG } from "@/mock/tradein-config";
import { isDeviceTaskBlocked } from "@/mock/eligibility";
import { getMonthsSince, isTradeInTargetAvailable } from "@/store/product-phase";
import { useProductPhase } from "@/composables/use-product-phase";
import type { Device } from "@/store/types";
import { apiRuntimeConfig, deviceE3Api, remoteApiEnabled } from "@/api/runtime";
import type { CanonicalTradeinEligibility, CanonicalTradeinQuote } from "@/api/device-e3-api";
import { captureAccountScope, isCurrentAccountScope } from "@/lib/account-scope";
import { isProductAvailable } from "@/store/product-availability";
import { productCatalogState, refreshProductCatalog } from "@/store/product-catalog";
import { originalCapacityCheckoutHref } from "@/components/checkout/checkout-keep-resume";
import { navTo } from "@/lib/route";
import { confirm } from "@/store/ui";
import { geoPolicyUserMessage } from "@/api/geo-policy-error";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { paymentAccessReady, paymentReadFailure, type PaymentAccess } from "@/store/payment-password";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { registerPageRecovery } from "@/lib/active-page-refresh";

function canTradeinDevice(device: Device) {
  return !isGiftTrialDevice(device) && canControlDevice(device);
}

type TradeinRead = { access: PaymentAccess; cause?: unknown; retryAt: number };
export type TradeinStripQuoteRead = {
  access: PaymentAccess | { status: "unavailable" };
  cause?: unknown;
  retryAt: number;
  fromLastRead: boolean;
};

// ── FEAT-DEV02 升级置换条 ──────────────────────────────────────────────
// 设备仓库行与赚取页设备操作面板共用同一资格判定与 retire 入口。
// 总开关关 / 免费设备(paidPriceUsdt=0)/ Cloud Share → 返回空对象 =
// 零痕迹；无合规目标也不显示入口，其余给「可抵 $X」chip + 置换 CTA。
// 预览采用最低价合资格目标的实际报价；进入结算后重新确认最终报价。
// `enabled` 为 false 时不读远端资格(操作面板只在打开时读取)。
export function useTradeinStrip(enabled: () => boolean = () => true) {
  const t = useT();
  const app = useApp();
  const tradeinSheet = useTradeinSheet();
  // 上架节奏门(FEAT-DEV02b):未正式上架且不在抢先购窗口的 SKU 不算升级目标。
  const phase = useProductPhase();
  const monthsSinceJoin = computed(() => getMonthsSince(app.user.joinedAt));
  const remoteEligibilityRows = ref(new Map<number, {
    sourceKey: string; request: number; target: string; price: number;
    quote?: Pick<CanonicalTradeinQuote, "discountUsdt" | "outputRatioPct" | "creditRatePct"> | null;
    quoteRequest: number; earnings: number | undefined;
    account: ReturnType<typeof captureAccountScope>; context: string;
  } & TradeinRead>());
  const eligibilityFailures = reactive(new Map<string, TradeinRead>());
  const quoteRateLimits = new Map<string, { access: Extract<PaymentAccess, { status: "limited" }>; cause: unknown }>();
  let remoteEligibilityRequest = 0;
  let remoteEligibilityContext = "";
  let remoteEligibilityMounted = true;

  function remoteEligibilitySourceKey(device: Device): string {
    return JSON.stringify([device.id, device.rowVersion, device.kind, device.productCode,
      device.activatedAt, device.activationUnconfirmed, device.pendingDeactivate,
      Boolean(device.currentTask), device.paidPriceUsdt]);
  }
  function remoteEligibilityContextKey(): string {
    return JSON.stringify([app.accountKey, app.accountBindingEpoch, apiRuntimeConfig.environment,
      apiRuntimeConfig.baseUrl, productCatalogState.status, productCatalogState.revision, phase.value]);
  }
  function remoteEligibilityRowCurrent(id: number, row: NonNullable<ReturnType<typeof remoteEligibilityRows.value.get>>): boolean {
    const device = app.devices.find(device => Number(device.id) === id);
    return remoteEligibilityMounted && enabled() && !app.deviceControlRestricted && isCurrentAccountScope(row.account)
      && row.context === remoteEligibilityContextKey() && productCatalogState.status === "ready"
      && remoteEligibilityRows.value.get(id)?.request === row.request
      && !!device && canTradeinDevice(device) && row.sourceKey === remoteEligibilitySourceKey(device);
  }
  async function refreshRemoteTradeinQuote(id: number, recoverDenied = false): Promise<void> {
    const row = remoteEligibilityRows.value.get(id);
    if (!row?.target || !remoteEligibilityRowCurrent(id, row) || !foregroundReadAllowed()
        || row.access.status === "denied" && !recoverDenied || Date.now() < row.retryAt) return;
    const target = row.target;
    const { environment, baseUrl } = apiRuntimeConfig;
    const quoteKey = JSON.stringify([row.account.accountKey, row.account.epoch, environment, baseUrl, id, target]);
    // Eligibility can rebuild the display row while the same quote request is cooling down.
    const limited = quoteRateLimits.get(quoteKey);
    if (limited && Date.now() < limited.access.retryNotBefore) {
      row.retryAt = limited.access.retryNotBefore;
      if (row.access.status !== "denied") {
        row.cause = limited.cause;
        row.access = limited.access;
      }
      return;
    }
    quoteRateLimits.delete(quoteKey);
    const device = app.devices.find(device => Number(device.id) === id)!;
    const version = device.rowVersion;
    row.earnings = device.cumulativeEarningsUsdt;
    const previous = row.access;
    if (previous.status !== "denied") row.access = { status: "pending" };
    const request = ++row.quoteRequest;
    const current = () => remoteEligibilityRowCurrent(id, row) && request === row.quoteRequest && target === row.target;
    try {
      const quote = await deviceE3Api.quote(id, target);
      if (!current()) return;
      const { discountUsdt, outputRatioPct, creditRatePct } = quote;
      const matches = quote.sourceDeviceId === id && quote.targetProductNo === target && quote.sourceRowVersion === version;
      row.quote = matches ? { discountUsdt, outputRatioPct, creditRatePct } : null;
      row.access = matches ? paymentAccessReady : { status: "changed" };
      row.cause = undefined;
      row.retryAt = 0;
    } catch (cause) {
      const access = paymentReadFailure(cause, "/api/app/trade-in/quote", "POST");
      if (access.status === "limited" && isCurrentAccountScope(row.account)
          && apiRuntimeConfig.environment === environment && apiRuntimeConfig.baseUrl === baseUrl) {
        quoteRateLimits.set(quoteKey, { access, cause });
      }
      if (!current()) return;
      row.retryAt = access.status === "limited" ? access.retryNotBefore : 0;
      const keepDenial = previous.status === "denied" && access.status !== "denied";
      row.access = keepDenial ? previous : access;
      if (!keepDenial) row.cause = cause;
      if (row.access.status === "denied") row.quote = null;
    }
  }
  async function refreshRemoteTradeinEligibility(sourceIds = app.devices.filter(canTradeinDevice).map(device => Number(device.id)),
    retry = false, recoverDenied = false): Promise<void> {
    const eligibleSourceIds = sourceIds.filter(id => {
      const device = app.devices.find(item => Number(item.id) === id);
      return !!device && canTradeinDevice(device);
    });
    if (!remoteApiEnabled || !enabled() || app.deviceControlRestricted || !remoteEligibilityMounted || !foregroundReadAllowed() || eligibleSourceIds.length === 0) return;
    const request = ++remoteEligibilityRequest;
    const account = captureAccountScope();
    const context = remoteEligibilityContextKey();
    if (!retry) {
      for (const device of app.devices.filter(device => eligibleSourceIds.includes(Number(device.id)))) {
        remoteEligibilityRows.value.set(Number(device.id), { sourceKey: remoteEligibilitySourceKey(device),
          request, target: "", price: Infinity, quoteRequest: 0, earnings: device.cumulativeEarningsUsdt, account, context,
          access: { status: "pending" }, retryAt: 0 });
      }
    }
    // The catalog store already shares current/in-flight reads for this account and environment.
    if (!(await refreshProductCatalog())) return;
    const rows = eligibleSourceIds.flatMap(id => {
      const row = remoteEligibilityRows.value.get(id);
      return row && (retry || row.request === request) && remoteEligibilityRowCurrent(id, row) ? [{ id, row }] : [];
    });
    if (rows.length === 0) return;
    const targets = PRODUCTS.filter(product => product.productType === "DEVICE" && isProductAvailable(product, phase.value));
    await Promise.allSettled(targets.map(async product => {
      const prior = eligibilityFailures.get(product.id);
      if (retry && !prior || prior && (Date.now() < prior.retryAt || prior.access.status === "denied" && !recoverDenied)) return;
      let snapshot: CanonicalTradeinEligibility;
      try {
        snapshot = await deviceE3Api.eligibility(product.id);
        if (context !== remoteEligibilityContextKey() || !isCurrentAccountScope(account) || !enabled() || app.deviceControlRestricted) return;
        eligibilityFailures.delete(product.id);
      } catch (cause) {
        if (context !== remoteEligibilityContextKey() || !isCurrentAccountScope(account) || !enabled() || app.deviceControlRestricted) return;
        const access = paymentReadFailure(cause, "/api/app/trade-in/eligibility", "POST");
        const keepDenial = prior?.access.status === "denied" && access.status !== "denied";
        eligibilityFailures.set(product.id, {
          access: keepDenial ? prior.access : access,
          cause: keepDenial ? prior.cause : cause,
          retryAt: access.status === "limited" ? access.retryNotBefore : 0,
        });
        if (access.status === "denied") {
          for (const { row } of rows) {
            if (row.target === product.id) {
              row.quote = null;
              row.access = access;
              row.cause = cause;
            }
          }
        }
        return;
      }
      if (!snapshot.enabled || !snapshot.eligible || snapshot.targetProductNo !== product.id) return;
      await Promise.allSettled(rows.map(async ({ id, row }) => {
        if (!remoteEligibilityRowCurrent(id, row) || !snapshot.sources.some(source => source.sourceDeviceId === id && source.eligible)
            || row.target && row.target !== product.id && (snapshot.targetPriceUsdt ?? Infinity) >= row.price) return;
        // Publish this row immediately; a cheaper authorized target may replace its preview later.
        if (row.target !== product.id) { row.quote = undefined; row.cause = undefined; row.retryAt = 0; }
        row.target = product.id;
        row.price = snapshot.targetPriceUsdt ?? Infinity;
        await refreshRemoteTradeinQuote(id, recoverDenied);
      }));
    }));
    for (const { id, row } of rows) {
      if (!row.target && remoteEligibilityRowCurrent(id, row)) row.access = paymentAccessReady;
    }
  }

  watch(
    () => enabled() && !app.deviceControlRestricted && JSON.stringify([remoteEligibilityContextKey(), app.devices.filter(canTradeinDevice).map(remoteEligibilitySourceKey)]),
    (value, _previous, onCleanup) => {
      let current = true;
      onCleanup(() => { current = false; });
      const context = remoteEligibilityContextKey();
      if (context !== remoteEligibilityContext || app.deviceControlRestricted) {
        remoteEligibilityRows.value = new Map();
        eligibilityFailures.clear();
      }
      remoteEligibilityContext = context;
      if (!value || !remoteApiEnabled) return;
      const devices = new Map(app.devices.filter(canTradeinDevice).map(device => [Number(device.id), device]));
      for (const [id, row] of remoteEligibilityRows.value) {
        const device = devices.get(id);
        if (!device || row.sourceKey !== remoteEligibilitySourceKey(device)) remoteEligibilityRows.value.delete(id);
      }
      // Account bindings finish synchronously after app.bindAccount; read in the next tick.
      void nextTick(() => {
        if (current) return refreshRemoteTradeinEligibility([...devices.keys()].filter(id => !remoteEligibilityRows.value.has(id)));
      });
    },
    { immediate: true, flush: "sync" },
  );
  watch(() => enabled() && !app.deviceControlRestricted && app.devices.map(device => [device.id, device.cumulativeEarningsUsdt]), () => {
    if (!remoteApiEnabled || app.deviceControlRestricted) return;
    for (const device of app.devices) {
      if (!canTradeinDevice(device)) continue;
      const row = remoteEligibilityRows.value.get(Number(device.id));
      if (row?.target && row.earnings !== device.cumulativeEarningsUsdt) void refreshRemoteTradeinQuote(Number(device.id));
    }
  }, { flush: "sync" });
  const recoverable = (access: PaymentAccess) => access.status === "limited" || access.status === "transient";
  const failed = () => [...eligibilityFailures.values(), ...remoteEligibilityRows.value.values()].some(row => recoverable(row.access));
  const denied = () => [...eligibilityFailures.values(), ...remoteEligibilityRows.value.values()].some(row => row.access.status === "denied");
  async function recover(recoverDenied = false) {
    if (app.deviceControlRestricted) return;
    await Promise.all([
      refreshRemoteTradeinEligibility(undefined, true, recoverDenied),
      ...[...remoteEligibilityRows.value].filter(([, row]) => !eligibilityFailures.has(row.target)
        && (recoverable(row.access) || (recoverDenied && row.access.status === "denied")))
        .map(([id]) => refreshRemoteTradeinQuote(id, recoverDenied)),
    ]);
  }
  useAutoRecovery({
    active: () => remoteApiEnabled && enabled() && !app.deviceControlRestricted, failed, retry: () => recover(),
    retryNotBefore: () => {
      const deadlines = [...eligibilityFailures.values(), ...remoteEligibilityRows.value.values()]
        .filter(row => recoverable(row.access)).map(row => row.retryAt);
      return deadlines.length ? Math.min(...deadlines) : 0;
    },
  });
  let release = () => {};
  watch([enabled, foregroundReadAllowed, () => app.deviceControlRestricted], ([open, allowed, restricted], [wasOpen, wasAllowed, wasRestricted]) => {
    release();
    if (!open || !allowed || restricted) return;
    release = registerPageRecovery({ failed: denied, pending: () => false,
      retry: async () => { await recover(true); return !denied(); }, quiet: () => false });
    if ((!wasOpen || !wasAllowed || wasRestricted) && denied()) void recover(true);
  });
  onScopeDispose(() => release());
  onScopeDispose(() => { remoteEligibilityMounted = false; remoteEligibilityRows.value = new Map(); });

  function tradeinStrip(d: Device): {
    tradeinCreditText?: string;
    tradeinQuoteAmount?: number;
    tradeinCtaLabel?: string;
    tradeinDisabledText?: string;
    tradeinQuoteRead?: TradeinStripQuoteRead;
  } {
    if (!canTradeinDevice(d)) return {};
    if (remoteApiEnabled) {
      const id = Number(d.id);
      const row = remoteEligibilityRows.value.get(id);
      if (!row || !remoteEligibilityRowCurrent(id, row)) return {};
      if (!row.target) {
        const read = eligibilityFailures.values().next().value ?? row;
        return { tradeinQuoteRead: {
          access: read.access.status === "ready" ? { status: "unavailable" } : read.access,
          cause: read.cause, retryAt: read.retryAt, fromLastRead: false,
        } };
      }
      const amount = row.quote?.discountUsdt;
      return {
        tradeinCtaLabel: row.access.status === "ready" ? t.value.tradein.stripCta : undefined,
        tradeinCreditText: row.access.status === "denied" ? undefined : t.value.tradein.remoteQuoteCreditLabel,
        tradeinQuoteAmount: amount,
        tradeinQuoteRead: { access: row.access, cause: row.cause, retryAt: row.retryAt,
          fromLastRead: amount !== undefined && row.access.status !== "ready" },
        tradeinDisabledText: row.access.status === "denied"
          ? geoPolicyUserMessage(row.access.cause, t.value.geoPolicy) || t.value.rewards.readDenied
          : recoverable(row.access) ? t.value.tradein.quoteUnavailable : undefined,
      };
    }
    if (!DEFAULT_TRADEIN_CONFIG.enabled) return {};
    const sourcePrice = getTradeinSourcePrice(d);
    if (sourcePrice <= 0) return {};
    const targets = PRODUCTS.filter(
      (p) =>
        p.productType === "DEVICE" && (!TRADEIN_LADDER_RULES.requireHigherPrice || p.price > sourcePrice) &&
        isTradeInTargetAvailable(p.unlocksAtPhase, phase.value, monthsSinceJoin.value),
    );
    if (targets.length === 0) return {};
    const credit = computeTradeInCredit(
      sourcePrice,
      Math.max(0, d.cumulativeEarningsUsdt ?? 0),
      Math.min(...targets.map((p) => p.price)),
    );
    return {
      tradeinCreditText: fmt(t.value.tradein.stripCredit, { credit: formatAmount(credit) }),
      tradeinQuoteAmount: credit,
      tradeinCtaLabel: t.value.tradein.stripCta,
    };
  }

  function handleTradein(d: Device, beforeOpen?: () => void) {
    if (!canTradeinDevice(d) || remoteApiEnabled && !tradeinStrip(d).tradeinCtaLabel) return;
    beforeOpen?.();
    try {
      const href = originalCapacityCheckoutHref(app.accountKey);
      if (href) { void navTo(href); return; }
    } catch {
      // The result of the user's own earlier purchase is unknown (03 §3.5.1 决定): a centred confirm whose way out is the
      // orders list; it does not continue the purchase.
      void confirm({ title: t.value.tradein.recoveryUnreadableTitle, message: t.value.tradein.recoveryUnreadableBody, icon: "warn",
        confirmLabel: t.value.tradein.recoveryViewOrders, cancelLabel: t.value.tradein.sheetCancel })
        .then(view => { if (view) void navTo("/pages/store/orders"); });
      return;
    }
    // 激活中且任务运行:阻断层(完成后可下架,查看任务/知道了),不硬拆(规格
    // DEV02A 异常2)。库存机的出厂任务不在跑,不阻断——判定单源 isDeviceTaskBlocked。
    if (!remoteApiEnabled && isDeviceTaskBlocked(d)) {
      tradeinSheet.showRetireBlock(d.id, deviceName(t.value, d));
      return;
    }
    tradeinSheet.showRetire(d.id);
  }

  function tradeinQuote(deviceId: string) {
    const id = Number(deviceId);
    const row = remoteEligibilityRows.value.get(id);
    return row?.target && remoteEligibilityRowCurrent(id, row) ? row.quote : undefined;
  }

  return { tradeinStrip, handleTradein, refreshRemoteTradeinEligibility, tradeinQuote, refreshRemoteTradeinQuote };
}
