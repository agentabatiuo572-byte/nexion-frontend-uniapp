import type { UiLocale } from "@/i18n";

// Support strong reminder (DS 03 §3.5 服务提醒弹窗, 04 §4.5 顶部悬浮条). zh/en/vi are the approved copy table
// (support-strong-reminder boards/app/copy.md); the role line reuses conversations.typeAdvisor in every language.
// a11yBar / a11yBarNoName are the bar's screen-reader name: {name} is the advisor's own name, {text} the first line.
export const strongReminderCopy: Record<UiLocale, { go: string; later: string; view: string; colon: string; a11yBar: string; a11yBarNoName: string }> = {
  zh: { go: "去查看", later: "稍后", view: "查看", colon: "：", a11yBar: "{name}发来的提醒：{text}{end}点按打开会话", a11yBarNoName: "专属客服发来的提醒：{text}{end}点按打开会话" },
  en: { go: "View", later: "Later", view: "View", colon: ": ", a11yBar: "Reminder from {name}: {text}{end} Tap to open chat", a11yBarNoName: "Reminder from your dedicated support: {text}{end} Tap to open chat" },
  vi: { go: "Xem ngay", later: "Để sau", view: "Xem", colon: ": ", a11yBar: "Nhắc nhở từ {name}: {text}{end} Chạm để mở cuộc trò chuyện", a11yBarNoName: "Nhắc nhở từ hỗ trợ riêng: {text}{end} Chạm để mở cuộc trò chuyện" },
  id: { go: "Lihat", later: "Nanti", view: "Lihat", colon: ": ", a11yBar: "Pengingat dari {name}: {text}{end} Ketuk untuk membuka chat", a11yBarNoName: "Pengingat dari CS pribadi Anda: {text}{end} Ketuk untuk membuka chat" },
  ms: { go: "Lihat", later: "Nanti dulu", view: "Lihat", colon: ": ", a11yBar: "Peringatan daripada {name}: {text}{end} Ketik untuk membuka sembang", a11yBarNoName: "Peringatan daripada ejen khusus anda: {text}{end} Ketik untuk membuka sembang" },
  fil: { go: "Tingnan", later: "Mamaya", view: "Tingnan", colon: ": ", a11yBar: "Paalala mula kay {name}: {text}{end} I-tap para buksan ang chat", a11yBarNoName: "Paalala mula sa iyong nakatalagang support: {text}{end} I-tap para buksan ang chat" },
  ru: { go: "Открыть", later: "Позже", view: "Открыть", colon: ": ", a11yBar: "Напоминание от {name}: {text}{end} Нажмите, чтобы открыть чат", a11yBarNoName: "Напоминание от персональной поддержки: {text}{end} Нажмите, чтобы открыть чат" },
  kk: { go: "Ашу", later: "Кейінірек", view: "Ашу", colon: ": ", a11yBar: "{name} жіберген еске салу: {text}{end} Чатты ашу үшін түртіңіз", a11yBarNoName: "Жеке кеңесші жіберген еске салу: {text}{end} Чатты ашу үшін түртіңіз" },
  uz: { go: "Ochish", later: "Keyinroq", view: "Ochish", colon: ": ", a11yBar: "{name} yuborgan eslatma: {text}{end} Chatni ochish uchun bosing", a11yBarNoName: "Shaxsiy menejer yuborgan eslatma: {text}{end} Chatni ochish uchun bosing" },
};
