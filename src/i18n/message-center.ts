import type { UiLocale } from "@/i18n";

export interface MessageCenterCopy {
  clearUnread: string;
  clearUnreadConfirmTitle: string;
  clearUnreadConfirmMessage: string;
  clearUnreadConfirm: string;
  clearUnreadPartialTitle: string;
  clearUnreadPartialDesc: string;
  deleteNoticeTitle: string;
  deleteNoticeMessage: string;
  pageLoadFailed: string;
  serviceCardLabel: string;
  serviceMarkReadFailed: string;
}

// Message center nav clear-unread, single-notice delete confirm, and unified cold failure (DS 04 §4.5).
export const messageCenterCopy: Record<UiLocale, MessageCenterCopy> = {
  zh: {
    clearUnread: "清除未读",
    clearUnreadConfirmTitle: "清除所有未读？",
    clearUnreadConfirmMessage: "通知和客服消息都会标为已读。",
    clearUnreadConfirm: "清除",
    clearUnreadPartialTitle: "部分未读未能清除",
    clearUnreadPartialDesc: "可以再次清除。",
    deleteNoticeTitle: "删除这条通知？",
    deleteNoticeMessage: "「{title}」将从消息里移除，删除后无法恢复。",
    pageLoadFailed: "消息暂时无法加载",
    serviceCardLabel: "客户服务",
    serviceMarkReadFailed: "未能标为已读，请重试。",
  },
  en: {
    clearUnread: "Clear unread",
    clearUnreadConfirmTitle: "Clear all unread?",
    clearUnreadConfirmMessage: "Notifications and support messages will be marked as read.",
    clearUnreadConfirm: "Clear",
    clearUnreadPartialTitle: "Some unread items weren't cleared",
    clearUnreadPartialDesc: "You can try clearing again.",
    deleteNoticeTitle: "Delete this notification?",
    deleteNoticeMessage: '"{title}" will be removed from Messages and can\'t be restored.',
    pageLoadFailed: "Messages couldn't be loaded",
    serviceCardLabel: "Support",
    serviceMarkReadFailed: "Couldn't mark as read. Please try again.",
  },
  vi: {
    clearUnread: "Xóa dấu chưa đọc",
    clearUnreadConfirmTitle: "Xóa tất cả dấu chưa đọc?",
    clearUnreadConfirmMessage: "Thông báo và tin nhắn hỗ trợ sẽ được đánh dấu đã đọc.",
    clearUnreadConfirm: "Xóa",
    clearUnreadPartialTitle: "Chưa xóa hết dấu chưa đọc",
    clearUnreadPartialDesc: "Bạn có thể thử lại.",
    deleteNoticeTitle: "Xóa thông báo này?",
    deleteNoticeMessage: '"{title}" sẽ bị xóa khỏi Tin nhắn và không thể khôi phục.',
    pageLoadFailed: "Chưa thể tải tin nhắn",
    serviceCardLabel: "Hỗ trợ khách hàng",
    serviceMarkReadFailed: "Chưa thể đánh dấu đã đọc. Vui lòng thử lại.",
  },
  id: {
    clearUnread: "Bersihkan belum dibaca",
    clearUnreadConfirmTitle: "Bersihkan semua yang belum dibaca?",
    clearUnreadConfirmMessage: "Notifikasi dan pesan CS akan ditandai sudah dibaca.",
    clearUnreadConfirm: "Bersihkan",
    clearUnreadPartialTitle: "Sebagian belum dibaca gagal dibersihkan",
    clearUnreadPartialDesc: "Anda dapat mencoba lagi.",
    deleteNoticeTitle: "Hapus notifikasi ini?",
    deleteNoticeMessage: '"{title}" akan dihapus dari Pesan dan tidak dapat dipulihkan.',
    pageLoadFailed: "Pesan gagal dimuat",
    serviceCardLabel: "Layanan pelanggan",
    serviceMarkReadFailed: "Gagal menandai dibaca. Coba lagi.",
  },
  ms: {
    clearUnread: "Kosongkan belum dibaca",
    clearUnreadConfirmTitle: "Kosongkan semua yang belum dibaca?",
    clearUnreadConfirmMessage: "Pemberitahuan dan mesej khidmat pelanggan akan ditanda sudah dibaca.",
    clearUnreadConfirm: "Kosongkan",
    clearUnreadPartialTitle: "Sebahagian belum dibaca gagal dikosongkan",
    clearUnreadPartialDesc: "Anda boleh cuba lagi.",
    deleteNoticeTitle: "Padam pemberitahuan ini?",
    deleteNoticeMessage: '"{title}" akan dibuang daripada Mesej dan tidak boleh dipulihkan.',
    pageLoadFailed: "Mesej gagal dimuatkan",
    serviceCardLabel: "Khidmat pelanggan",
    serviceMarkReadFailed: "Gagal ditanda dibaca. Sila cuba lagi.",
  },
  fil: {
    clearUnread: "Alisin ang hindi pa nabasa",
    clearUnreadConfirmTitle: "Alisin lahat ng hindi pa nabasa?",
    clearUnreadConfirmMessage: "Mamarkahang nabasa ang mga notification at mensahe ng support.",
    clearUnreadConfirm: "Alisin",
    clearUnreadPartialTitle: "May ilang hindi pa nabasa na hindi naalis",
    clearUnreadPartialDesc: "Maaari mong subukan ulit.",
    deleteNoticeTitle: "I-delete ang notification na ito?",
    deleteNoticeMessage: 'Aalisin ang "{title}" sa Mensahe at hindi na ito maibabalik.',
    pageLoadFailed: "Hindi ma-load ang mga mensahe",
    serviceCardLabel: "Suporta sa customer",
    serviceMarkReadFailed: "Hindi namarkahang nabasa. Subukan ulit.",
  },
  ru: {
    clearUnread: "Очистить непрочитанные",
    clearUnreadConfirmTitle: "Сбросить все непрочитанные?",
    clearUnreadConfirmMessage: "Уведомления и сообщения поддержки будут отмечены прочитанными.",
    clearUnreadConfirm: "Сбросить",
    clearUnreadPartialTitle: "Часть непрочитанных не сбросилась",
    clearUnreadPartialDesc: "Попробуйте повторить.",
    deleteNoticeTitle: "Удалить это уведомление?",
    deleteNoticeMessage: "«{title}» будет удалено из Сообщений без возможности восстановления.",
    pageLoadFailed: "Не удалось загрузить сообщения",
    serviceCardLabel: "Служба поддержки",
    serviceMarkReadFailed: "Не удалось отметить прочитанным. Попробуйте ещё раз.",
  },
  kk: {
    clearUnread: "Оқылмағандарды тазалау",
    clearUnreadConfirmTitle: "Барлық оқылмағанды тазалайсыз ба?",
    clearUnreadConfirmMessage: "Хабарландырулар мен қолдау хабарлары оқылды деп белгіленеді.",
    clearUnreadConfirm: "Тазалау",
    clearUnreadPartialTitle: "Кейбір оқылмағандар тазаланбады",
    clearUnreadPartialDesc: "Қайта тазалап көріңіз.",
    deleteNoticeTitle: "Бұл хабарландыруды жоясыз ба?",
    deleteNoticeMessage: "«{title}» Хабарлардан жойылады және қалпына келтірілмейді.",
    pageLoadFailed: "Хабарлар жүктелмеді",
    serviceCardLabel: "Қолдау қызметі",
    serviceMarkReadFailed: "Оқылды деп белгіленбеді. Қайталап көріңіз.",
  },
  uz: {
    clearUnread: "Oʻqilmaganlarni tozalash",
    clearUnreadConfirmTitle: "Barcha oʻqilmaganlar tozalansinmi?",
    clearUnreadConfirmMessage: "Bildirishnomalar va yordam xabarlari oʻqilgan deb belgilanadi.",
    clearUnreadConfirm: "Tozalash",
    clearUnreadPartialTitle: "Ayrim oʻqilmaganlar tozalanmadi",
    clearUnreadPartialDesc: "Qayta urinib koʻrishingiz mumkin.",
    deleteNoticeTitle: "Bu bildirishnoma oʻchirilsinmi?",
    deleteNoticeMessage: '"{title}" Xabarlardan oʻchiriladi va uni tiklab boʻlmaydi.',
    pageLoadFailed: "Xabarlarni yuklab boʻlmadi",
    serviceCardLabel: "Mijozlarni qoʻllab-quvvatlash",
    serviceMarkReadFailed: "Oʻqilgan deb belgilab boʻlmadi. Qayta urinib koʻring.",
  },
};
