import type { ConvMessage } from "@/domain/support";

/** The server stores 「打开链接」 as the body of a LINK message sent without text; it is not copy for the user. */
export function isDefaultLinkBody(text: string): boolean {
  return !text || text === "打开链接";
}

/** A list preview names a LINK without text by its action. */
export function linkActionLabel(target: NonNullable<ConvMessage["linkTarget"]>["type"], copy: { home: string; wallet: string; support: string }): string {
  return { HOME: copy.home, WALLET: copy.wallet, SUPPORT: copy.support }[target];
}
