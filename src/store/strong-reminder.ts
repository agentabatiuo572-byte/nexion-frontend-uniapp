// 占位，逻辑由后续项接入：读取待查看、算出 surface（账号、路由、资金页、客服会话页、其他弹层、本次运行是否已收起、点开中）、
// 收起记录、点开导航与上报都在后续逻辑项里换成真实实现（briefs/contract.md）。界面只读 reminder、surface，只调 collapse()、
// openConversation()；这四个名字和形状不能改。
import { defineStore } from "pinia";
import { ref } from "vue";

export interface StrongReminderView {
  messageId: number;
  conversationNo: string;
  content: string;
  /** Backend LocalDateTime, the same format as conversation messages. */
  createdAt: string;
  /** null: no name, the UI shows the dedicated-support fallback. */
  senderName: string | null;
  /** The author's own photo once read; null shows the brand cartoon (reading, failed, none). */
  avatarSrc: string | null;
}

export type StrongReminderSurface = "none" | "dialog" | "bar";

export const useStrongReminder = defineStore("strongReminder", () => {
  const reminder = ref<StrongReminderView | null>(null);
  const surface = ref<StrongReminderSurface>("none");

  // 「稍后」、点蒙层、Android 返回、H5 返回、Esc 都走这里。
  function collapse(): void {
    if (surface.value === "dialog") surface.value = "bar";
  }

  // 「去查看」和点悬浮条都走这里；导航、离页守卫、上报在后续逻辑项里接入。
  function openConversation(): void {
    surface.value = "none";
  }

  return { reminder, surface, collapse, openConversation };
});
