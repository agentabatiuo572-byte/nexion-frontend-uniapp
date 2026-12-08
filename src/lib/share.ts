import { formatAmount } from "./amount-display";
// FEAT-SHARE01 分享底座 — 单源分享链接 + 渠道 intent 解析 + 分享事件与任务接线。
// 规格: PRD/specs/FEAT-SHARE01-invite-chain.md [FEAT-SHARE1]。
// 链接构造全站唯一入口(禁页面自拼 nexgrid.ai/ref/);渠道表来自 platform
// config(运营可调);分享事件 client 记录(server-canonical `share.performed`)。
import { useApp } from "@/store/app";
import { postMoneyBillsOnce, type ReceiptDraft } from "@/lib/money-receipt";
import { useConfig } from "@/store/config";
import { useQuest } from "@/store/quest";
import { toast } from "@/store/ui";
import { fmt } from "@/i18n/format";
import { useT } from "@/i18n/use-t";
import type { ShareChannelDef } from "@/store/config-types";
import { remoteApiEnabled, shareEventApi } from "@/api/runtime";
import { useReferralReward } from "@/store/referral-reward";
import type { ShareEventChannel } from "@/api/share-event-api";
import { captureAccountScope, isCurrentAccountScope } from "@/lib/account-scope";
import { requireCryptoUuid } from "@/lib/secure-command-id";
import { runShareEventFlight } from "@/lib/share-event-flight";
import { referralShareText } from "@/lib/referral-reward-gate";

// §8.1.1 邀请人回报口径:每注册好友 lifetime 贡献估值(展示用)× 阶段倍率。
// 单一常量源 — invite-earn-card 与渠道面板共用,禁再写局部镜像(F4)。
export const INVITER_REWARD_USDT_ESTIMATE = 200;
export const INVITER_REWARD_NEX = 200;

export type ShareSurface = "team_hero" | "poster_sheet" | "share_sheet" | "proof";

export interface ShareEventRecord {
  channel: string;
  surface: ShareSurface;
  sharedAt: number; // ms epoch
}

const EVENTS_KEY = "nexgrid-share-events-v1";
const EVENTS_CAP = 50;
const SHARE_EVENT_CHANNELS = new Set<ShareEventChannel>([
  "telegram", "zalo", "whatsapp", "messenger", "sms", "x",
  "copy", "poster", "system", "code", "link",
]);

// 邀请码由服务端首次确认后按账号和API服务持久缓存；奖励刷新不清空它。
// 未取得该账号的真实邀请码时返回空串，不回退到演示身份。
export function currentShareReferralCode(): string {
  if (remoteApiEnabled) return useReferralReward().referralCode;
  return useApp().user.referralCode.trim();
}

// 服务端模式只使用已加载的分享基址；本地演示可回退到 H5 origin。
// 无码或无服务端基址返回空串，全部分享入口据此 fail closed。
export function buildShareLink(referralCode = currentShareReferralCode()): string {
  const code = referralCode.trim();
  if (!code) return "";
  // Polling retains the last validated public base; initial/failing loads have no share authority.
  if (remoteApiEnabled && ["idle", "failed"].includes(useConfig().configStatus)) return "";
  const base = useConfig().config.share.baseUrl;
  if (base) return `${base}${code}`;
  if (remoteApiEnabled) return "";
  // #ifdef H5
  if (typeof location !== "undefined") {
    return `${location.origin}${location.pathname}#/pages/ref/code?code=${code}`;
  }
  // #endif
  // 非 H5 且未配置 → canonical 域名兜底(F1 域名单源)。
  return `https://nexgrid.ai/ref/${code}`;
}

export function notifyUnavailableShareLink(): void {
  const t = useT();
  toast.info(currentShareReferralCode() ? t.value.share.linkUnavailable : t.value.share.noCodeYet);
  if (remoteApiEnabled && useConfig().configStatus === "failed") void useConfig().ensureLoaded();
}

// 邀请文案(渠道预填):礼包金额 config 派生,en/zh 镜像模板。
export function buildShareText(): string {
  if (remoteApiEnabled) return "";
  const t = useT();
  const rewards = useConfig().config.rewards;
  if (!rewards.enabled) return `${t.value.team.sharingStillAvailable} ${buildShareLink()}`.trim();
  const gift = rewards.welcomeGift;
  return fmt(t.value.share.shareText, { usd: formatAmount(gift.usdtAmount), nex: formatAmount(gift.nexAmount), link: buildShareLink() });
}

// web 型渠道 intent URL({link}/{text} URL-encode 后代入);非 web 型返回 null。
export function channelIntentUrl(def: ShareChannelDef, link: string, text: string): string | null {
  if (!def.urlTemplate) return null;
  const configuredText = def.textTemplate
    ? def.textTemplate.replace("{link}", link)
    : text;
  return def.urlTemplate.replace("{link}", encodeURIComponent(link)).replace("{text}", encodeURIComponent(configuredText));
}

// 渠道可见性([FEAT-SHARE3] 平台矩阵):enabled 过滤;H5 上 system 需
// navigator.share 支持。scheme 型(Zalo / Messenger)照常展示,点击走「复制文案 + 引导到该 App 粘贴」。
export function visibleChannels(): ShareChannelDef[] {
  const list = useConfig().config.share.channels.filter((c) => c.enabled);
  // #ifdef H5
  return list.filter(
    (c) => c.intentType !== "system" || (typeof navigator !== "undefined" && typeof navigator.share === "function"),
  );
  // #endif
  // #ifdef APP-PLUS
  // ponytail: App 壳 v1 按配置默认序展示;已装检测(plus.runtime)接入时在此过滤。
  // system 项走 uni.shareWithSystem(见 activateChannel)。
  return list;
  // #endif
  // Other platforms have no system share implementation.
  return list.filter((c) => c.intentType !== "system");
}

export function copyText(data: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      uni.setClipboardData({ data, showToast: false, success: () => resolve(true), fail: () => resolve(false) });
    } catch {
      resolve(false);
    }
  });
}

// 渠道激活(渠道面板 + 海报面板共用,单一实现):按 intentType 分派 —
// web 直开 intent(拦截失败降级复制,异常3);scheme 复制引导(异常4);
// copy 复制链接(失败禁误报,FEAT-SHARE1 异常3);system 走 navigator.share。
// poster 型由组件层自行处理(切面板),这里 no-op。
/**
 * 哪些渠道意图**本身**算一次分享。
 *
 * 🔴 zentao #199:判据必须有单一宿主 —— 上一轮只在 `invite-earn-card.vue` 里按这条原则
 * 修掉了「复制链接」,而 `activateChannel` 的 `copy` 分支仍记事件,于是同一个缺陷从
 * 「立即分享」面板那条路径又漏了出来。
 *
 * · `copy`   —— 否。只是把文本放进剪贴板,用户没有把内容发到任何渠道。
 * · `poster` —— 否。海报产物留在本地,没有发出去。
 * · `scheme` —— 否。当前实现只复制文本,尚无渠道确认。
 * · `web` / `system` —— 是。真的打开了目标渠道 / 走完了系统分享面板。
 */
export function shareIntentRecordsEvent(intentType: ShareChannelDef["intentType"]): boolean {
  return intentType === "web" || intentType === "system";
}

export function shareChannelAllowed(channel: Pick<ShareChannelDef, "intentType">): boolean {
  return !remoteApiEnabled || !shareIntentRecordsEvent(channel.intentType) || !useReferralReward().codeReadDenied;
}

export async function activateChannel(def: ShareChannelDef, surface: ShareSurface, label: string): Promise<void> {
  if (!shareChannelAllowed(def)) return;
  const t = useT();
  const accountScope = captureAccountScope();
  const referralCode = currentShareReferralCode();
  const link = buildShareLink(referralCode);
  if (!link) {
    notifyUnavailableShareLink();
    return;
  }
  // External actions cannot be recalled. Their late result belongs only to
  // the initiating account generation and its confirmed invitation link.
  const current = () => isCurrentAccountScope(accountScope)
    && currentShareReferralCode() === referralCode && buildShareLink() === link && shareChannelAllowed(def);
  const remoteRewardEnabled = useReferralReward().snapshot?.rewardEnabled === true;
  const text = remoteApiEnabled
    ? referralShareText(
      remoteRewardEnabled,
      def.textTemplate ?? "{link}",
      `${t.value.team.sharingStillAvailable} {link}`,
      link,
    )
    : buildShareText();
  const effectiveDef = remoteApiEnabled && !remoteRewardEnabled
    ? { ...def, textTemplate: undefined }
    : def;
  switch (def.intentType) {
    case "web": {
      const url = channelIntentUrl(effectiveDef, link, text);
      if (!url) return;
      let opened = false;
      // #ifdef H5
      if (url.startsWith("sms:")) {
        location.href = url;
        opened = true;
      } else {
        opened = !!window.open(url, "_blank");
      }
      // #endif
      // #ifndef H5
      const plusRuntime = (globalThis as { plus?: { runtime: { openURL: (u: string) => void } } }).plus?.runtime;
      if (plusRuntime) {
        plusRuntime.openURL(url);
        opened = true;
      }
      // #endif
      if (opened) {
        if (!current()) return;
        await recordShareEvent(def.key, surface);
      } else {
        // 异常3:intent 被拦 → 复制降级;复制也失败则禁误报、不计事件(防白耗一次性任务奖励)。
        const ok = await copyText(text);
        if (!current()) return;
        if (ok) {
          toast.info(fmt(t.value.share.openFailedCopied, { channel: label }));
        } else {
          toast.info(t.value.share.copyFailed);
        }
      }
      break;
    }
    case "scheme": {
      // 当前 scheme 渠道只提供复制引导,并未确认内容已发送。
      const ok = await copyText(text);
      if (!current()) return;
      if (ok) {
        toast.info(fmt(t.value.share.schemeCopied, { channel: label }));
      } else {
        toast.info(t.value.share.copyFailed);
      }
      break;
    }
    case "copy": {
      // 🔴 zentao #199:「复制链接」**不是分享事件**。它只是把文本放进剪贴板,用户并没有
      //   把内容发到任何渠道。此前这里也调了 recordShareEvent,于是点一次复制就会打
      //   `POST /api/share/event`,任务校验不通过时后端回 422,用户先看到「链接已复制」、
      //   紧接着又看到「分享已发出,但服务端暂时无法验证任务,未发放奖励」——
      //   一次纯本地操作被说成了一次失败的分享。
      //   scheme 和 web 拦截后的复制降级同样不能证明内容已发送。
      const ok = await copyText(link);
      if (!current()) return;
      if (ok) {
        toast.success(t.value.team.inviteLinkCopied);
      } else {
        toast.info(t.value.share.copyFailed);
      }
      break;
    }
    case "system": {
      // #ifdef H5
      try {
        await navigator.share({ title: "UVEL", text, url: link });
        if (!current()) return;
        await recordShareEvent(def.key, surface);
      } catch (error) {
        // Dismissal is silent; a real failure leaves a useful local recovery path.
        if (current() && (error as { name?: string } | null)?.name !== "AbortError") toast.info(t.value.share.actionFailed);
      }
      // #endif
      // #ifdef APP-PLUS
      {
        // Same rule as the web branch: only a reported success counts as a share; a dismissal is silent.
        const result = await new Promise<true | string>((resolve) => {
          uni.shareWithSystem({
            type: "text",
            summary: text,
            href: text.includes(link) ? undefined : link,
            success: () => resolve(true),
            fail: (error: { errMsg?: string } | undefined) => resolve(error?.errMsg ?? ""),
          });
        });
        if (!current()) return;
        if (result === true) await recordShareEvent(def.key, surface);
        else if (!/cancel/i.test(result)) toast.info(t.value.share.actionFailed);
      }
      // #endif
      break;
    }
    case "poster":
      break;
  }
}

function readEvents(): ShareEventRecord[] {
  try {
    const s = uni.getStorageSync(EVENTS_KEY);
    if (Array.isArray(s)) return s as ShareEventRecord[];
  } catch {
    // first run
  }
  return [];
}

// 分享事件:client 追加记录(PROD: POST /api/share/event),并幂等触发首日任务
// invite_friend——quest store 只记完成,入账 + 账单 + toast 在这里组合
// (对齐 quest.ts 头注的调用层组合约定)。
export async function recordShareEvent(channel: string, surface: ShareSurface): Promise<boolean> {
  // Clipboard and local poster actions never complete a share, even if a
  // configured channel routes through another intent branch.
  if (channel === "copy" || channel === "code" || channel === "link" || channel === "poster") return false;
  if (remoteApiEnabled) {
    if (useReferralReward().codeReadDenied || !SHARE_EVENT_CHANNELS.has(channel as ShareEventChannel)) return false;
    const accountScope = captureAccountScope();
    const sourceEnvironment = "PRODUCTION" as const;
    const runId = "";
    const current = () => isCurrentAccountScope(accountScope);
    let recordedOnly = false;
    return runShareEventFlight({
      send: async () => {
        const eventId = `share-${requireCryptoUuid()}`;
        const receipt = await shareEventApi.record({
          eventId,
          channel: channel as ShareEventChannel,
          surface,
          sourceEnvironment,
          runId,
        }, `share-event:${eventId}`);
        recordedOnly = receipt.status === "RECORDED";
      },
      isCurrent: current,
      refresh: () => useQuest().refreshRemote(),
      onFailure: () => {
        if (recordedOnly) return;
        const t = useT();
        toast.info(t.value.share.eventFailed);
      },
    });
  }
  try {
    const next = [...readEvents(), { channel, surface, sharedAt: Date.now() }].slice(-EVENTS_CAP);
    uni.setStorageSync(EVENTS_KEY, next);
  } catch {
    // storage unavailable — 事件缺失不阻断分享
  }
  // 🔴 与领奖族同一套顺序:先发钱(幂等)→ 后消费资格(2026-08-04 独立验收指出 quest 族
  // 三处漏改)。原来是先 markComplete 消费掉,发钱失败就 return —— 任务标记已置、奖归零,
  // 而 quest 是一次性的,再也拿不到。奖励从静态表就能查到,顺序反得过来。
  const quest = useQuest();
  if (quest.isComplete("invite_friend")) return true;
  const task = quest.QUEST_TASKS.find((tk) => tk.id === "invite_friend");
  if (!task) return false;
  const t = useT();
  const ref = `QST-invite_friend`; // 稳定 ref:任务一次性,带时间戳会让判重永不命中
  // 同一次任务完成的两腿一次落盘 —— 入账由收据的 amount/symbol 派生,不再单独 credit*。
  const drafts: ReceiptDraft[] = [];
  if (task.usdtReward) drafts.push({ type: "bonus", symbol: "USDT", amount: task.usdtReward, status: "posted", memo: t.value.share.questRewardMemo, ref });
  if (task.nexReward) drafts.push({ type: "bonus", symbol: "UVT", amount: task.nexReward, status: "posted", memo: t.value.share.questRewardMemo, ref });
  if (drafts.length && postMoneyBillsOnce(drafts) !== "ok") return false;
  if (!useQuest().markComplete("invite_friend").firstTime) return false; // 消费失败:重试命中同 ref 不再发
  toast.success(`+${formatAmount(task.nexReward)} UVT · +$${formatAmount(task.usdtReward ?? 0)}`, t.value.share.questRewardToast);
  return true;
}
