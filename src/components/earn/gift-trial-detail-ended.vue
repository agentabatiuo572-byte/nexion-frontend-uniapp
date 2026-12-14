<script setup lang="ts">
import { computed } from "vue";
import { dateLocale } from "@/i18n/format";
import { useT } from "@/i18n/use-t";
import { formatGiftTrialEndedAt, resolveGiftTrialImage } from "./gift-trial-display";

const props = defineProps<{
  productName?: string | null;
  productNo?: string | null;
  imageUrl?: string | null;
  reason: "USER_STOPPED" | "EXPIRED" | null | undefined;
  endedAt: number | null | undefined;
}>();

const t = useT();
const imageSrc = computed(() => props.imageUrl || resolveGiftTrialImage(null, props.productNo));
const endedAtText = computed(() => formatGiftTrialEndedAt(props.reason, props.endedAt, t.value.giftTrial, dateLocale()));
</script>
