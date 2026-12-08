import { normalizeBankHolderDraft } from "./bank-directory";

export function syncBankHolderInput(field: HTMLInputElement): string {
  const raw = field.value;
  const holder = normalizeBankHolderDraft(raw);
  if (holder !== raw) {
    const start = field.selectionStart ?? raw.length;
    const end = field.selectionEnd ?? raw.length;
    const direction = field.selectionDirection ?? "none";
    field.value = holder;
    field.setSelectionRange(normalizeBankHolderDraft(raw.slice(0, start)).length,
      normalizeBankHolderDraft(raw.slice(0, end)).length, direction);
  }
  return holder;
}

export function connectBankHolderInput(row: HTMLElement) {
  let composing = false;
  const onEdit = (event: Event) => {
    if (!(event.target instanceof HTMLInputElement)) return;
    if (event.type === "compositionstart") { composing = true; return; }
    if (event.type === "compositionend" || event.type === "blur") composing = false;
    if (composing || (event as InputEvent).isComposing) return;
    syncBankHolderInput(event.target);
  };
  // Capture the final DOM edit before uni-input copies it to its throttled input model.
  const events = ["input", "compositionstart", "compositionend", "blur"];
  for (const name of events) row.addEventListener(name, onEdit, true);
  return () => { for (const name of events) row.removeEventListener(name, onEdit, true); };
}

type HolderView = { stopHolderInput?: () => void };
export const bankHolderInputView = {
  beforeUnmount(this: HolderView) { this.stopHolderInput?.(); },
  methods: {
    bind(this: HolderView, id: string) {
      this.stopHolderInput?.();
      if (!id) return;
      const attach = () => {
        const row = document.getElementById(id);
        if (row) this.stopHolderInput = connectBankHolderInput(row);
        return !!row;
      };
      if (!attach()) {
        const frame = requestAnimationFrame(attach);
        this.stopHolderInput = () => cancelAnimationFrame(frame);
      }
    },
  },
};
