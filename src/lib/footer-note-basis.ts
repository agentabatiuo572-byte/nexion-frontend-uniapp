// 03 §3.6.1 卡片里文字＋按钮: text beside its action stays there while it fits in two lines. Its flex-basis is the wider
// line when its words are split into two balanced lines (CJK breaks anywhere, about 1em a character; other scripts break
// between words, about 0.55em a character), so the row wraps, the action to the bottom-right and the text across the full
// width, only when the text would need a third line. Same rule as the referral card's footer. `scale` converts a line set
// smaller than the element the basis sits on (a 12px status under a 14px title: 12 / 14).
export function footerNoteBasis(text: string, scale = 1): string {
  const cjk = /[\u3000-\u9fff\uff00-\uffef]/;
  const width = (s: string) => { let em = 0; for (const ch of s) em += cjk.test(ch) ? 1 : 0.55; return em; };
  const sep = cjk.test(text) ? "" : " ";
  const words = text.split(sep);
  let best = width(text);
  for (let i = 1; i < words.length; i++) best = Math.min(best, Math.max(width(words.slice(0, i).join(sep)), width(words.slice(i).join(sep))));
  return `${(best * scale).toFixed(1)}em`;
}
