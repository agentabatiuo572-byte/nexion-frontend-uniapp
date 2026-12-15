import type { UiLocale } from "./index";
import { strongReminderCopy } from "./strong-reminder";

const messages: Record<UiLocale, { advisor: string; openFailed: string; rewardNote: string }> = {
  zh: { advisor: "专属顾问", openFailed: "暂时无法打开，请重试", rewardNote: "专属奖励待领取" },
  en: { advisor: "Dedicated advisor", openFailed: "Unable to open right now. Please try again.", rewardNote: "Your reward is waiting" },
  vi: { advisor: "Cố vấn riêng", openFailed: "Tạm thời không thể mở. Vui lòng thử lại.", rewardNote: "Phần thưởng riêng đang chờ bạn" },
  id: { advisor: "Penasihat pribadi", openFailed: "Saat ini tidak dapat dibuka. Silakan coba lagi.", rewardNote: "Hadiah khusus Anda menanti" },
  ms: { advisor: "Penasihat peribadi", openFailed: "Tidak dapat dibuka buat masa ini. Sila cuba lagi.", rewardNote: "Ganjaran istimewa anda menanti" },
  fil: { advisor: "Personal na tagapayo", openFailed: "Hindi mabuksan ngayon. Pakisubukang muli.", rewardNote: "Naghihintay ang espesyal mong reward" },
  ru: { advisor: "Личный консультант", openFailed: "Сейчас открыть не удалось. Попробуйте ещё раз.", rewardNote: "Ваша персональная награда ждёт вас" },
  kk: { advisor: "Жеке кеңесші", openFailed: "Қазір ашу мүмкін емес. Қайталап көріңіз.", rewardNote: "Жеке сыйлығыңыз сізді күтуде" },
  uz: { advisor: "Shaxsiy maslahatchi", openFailed: "Hozir ochib boʻlmadi. Qayta urinib koʻring.", rewardNote: "Maxsus mukofotingiz sizni kutmoqda" },
};

export function importantNoticeCopy(locale: UiLocale) {
  return { ...messages[locale], later: strongReminderCopy[locale].later };
}
