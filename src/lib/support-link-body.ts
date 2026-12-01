/** The server stores 「打开链接」 as the body of a LINK message sent without text; it is not copy for the user. */
export function isDefaultLinkBody(text: string): boolean {
  return !text || text === "打开链接";
}
