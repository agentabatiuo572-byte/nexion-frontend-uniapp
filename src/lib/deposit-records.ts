import { exactDepositAmount, type CregisDeposit } from "@/api/cregis-deposit-api";
import { isVisibleUsdtNetwork } from "@/lib/usdt-network-options";
import type { DepositRecord } from "@/store/types";

/** One row of 最近充值 / 到账进度: an on-chain deposit read from the server, or a bank record from the deposits store. */
export type DepositListRecord = Omit<DepositRecord, "status"> & {
  status: DepositRecord["status"] | "reorg_investigating" | "provider_conflict_hold" | "reorg_reversed";
  reviewHold?: boolean;
  grossExact?: string | null;
  creditedExact?: string | null;
};

/** GET /api/deposits rows on the visible networks, as list records (newest first is the caller's sort). */
export function chainDepositRecords(rows: CregisDeposit[]): DepositListRecord[] {
  return rows.filter((row) => isVisibleUsdtNetwork(row.network)).map((row) => ({
    depositId: row.depositId, channel: row.network === "ERC20" ? "usdt-erc20" : "usdt-bep20", txHash: row.txHash,
    address: row.address, grossAmountUsdt: row.grossAmountUsdt,
    grossExact: exactDepositAmount(row.grossAmountUsdt, row.grossAmountUsdtExact),
    creditedExact: exactDepositAmount(row.creditedUsdt, row.creditedUsdtExact),
    feeUsdt: row.creditedUsdt > 0 ? row.grossAmountUsdt - row.creditedUsdt : 0,
    creditedUsdt: row.creditedUsdt,
    confirmations: row.confirmations, requiredConfirmations: row.requiredConfirmations ?? undefined,
    reviewHold: row.status === "REVIEW_HOLD",
    status: row.status === "CREDITED" ? "credited"
      : row.status === "REORG_INVESTIGATING" ? "reorg_investigating"
      : row.status === "PROVIDER_CONFLICT_HOLD" ? "provider_conflict_hold"
      : row.status === "REFUNDED" ? "returned"
      : row.status === "REORG_REVERSED" ? "reorg_reversed"
      : row.status === "CONFIRMING" ? "confirming" : "dust_hold",
    createdAt: row.createdAt, creditedAt: row.creditedAt ?? undefined,
  }));
}
