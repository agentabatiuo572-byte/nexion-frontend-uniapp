import { watch } from "vue";
import { remoteApiEnabled } from "@/api/runtime";
import { isSingleSkuVoucher, type VoucherDef } from "@/mock/vouchers";
import {
  productCatalogLanguageReadFailed,
  productCatalogPresentation,
  productCatalogState,
  revalidateProductCatalog,
} from "@/store/product-catalog";
import { onShow } from "./use-tab-page-lifecycle";

type VoucherTargetStatus = "available" | "unavailable" | "unknown";

const catalogReadFailed = () => productCatalogState.status === "error" || productCatalogLanguageReadFailed.value;

export function voucherTargetStatus(voucher: VoucherDef): VoucherTargetStatus {
  if (!isSingleSkuVoucher(voucher)) return "available";
  const catalog = productCatalogPresentation.value;
  if (!remoteApiEnabled || !catalog || productCatalogState.status !== "ready" || catalogReadFailed()) return "unknown";
  return catalog.products.some(product => product.id === voucher.applicableSkus[0]) ? "available" : "unavailable";
}

export function useVoucherTargetAvailability(needed: () => boolean) {
  const active = () => remoteApiEnabled && needed();
  const read = () => {
    if (active()) void revalidateProductCatalog();
  };
  watch(active, read, { immediate: true });
  onShow(read);

  return voucherTargetStatus;
}
