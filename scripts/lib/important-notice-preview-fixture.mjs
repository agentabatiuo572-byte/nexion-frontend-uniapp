import { previewSelectedAccountId } from './prototype-demo-identity.mjs';

export const importantNoticeScenes = [
  ['none', '没有待处理'],
  ...Array.from({ length: 8 }, (_, i) => [`V${i + 1}`, `等级晋升 V${i + 1} · 奖励和顾问 IM`]),
  ['fallback', '等级晋升 · 兜底 IM'],
  ['purchase', '首次购买 · 站内页面'],
  ['withdrawal', '首次提现 · 专属客服'],
  ['frozen', '提现已暂停'],
  ['review', '付款确认中 · 同时待处理首次购买'],
  ['reminder', '同时有客服强提醒'],
  ['read-error', '读取失败'],
  ['open-error', '打开失败 · 站内市场已关闭'],
  ['notification', '从通知行打开 · 已过期'],
  ['disabled', '模板已关的通知行'],
];

const support = { type: 'SUPPORT_CHAT' };
function render(row, locale) {
  const { noticeNo, eventKey, createdAt, expiresAt, action, advisorId } = row;
  const text = (zh, en, vi) => locale === 'zh' ? zh : locale === 'vi' ? vi : en;
  const funds = eventKey === 'WITHDRAWAL_FROZEN' || eventKey === 'PURCHASE_REVIEW';
  const notice = { noticeNo, eventKey, category: funds ? 'FUNDS' : 'CONGRATS', createdAt, expiresAt, action,
    ...(advisorId && { advisorId }), reward: '', note: '', buttonLabel: text('联系客服', 'Contact support', 'Liên hệ hỗ trợ') };
  if (eventKey === 'WITHDRAWAL_FROZEN') return { ...notice,
    title: text('提现已暂停', 'Withdrawal paused', 'Lệnh rút đang tạm dừng'),
    body: text('款项暂不可用，客服可以帮你核查。', 'These funds are temporarily unavailable. Support can help review this.', 'Khoản tiền tạm thời chưa khả dụng. Hãy liên hệ hỗ trợ để kiểm tra.') };
  if (eventKey === 'PURCHASE_REVIEW') return { ...notice,
    title: text('付款正在确认中', 'Confirming your payment', 'Đang xác nhận thanh toán'),
    body: text('请勿再次付款。需要帮助可以联系客服。', 'Please do not pay again. Contact support if you need help.', 'Vui lòng không thanh toán lại. Liên hệ hỗ trợ nếu cần.') };
  if (eventKey === 'FIRST_PURCHASE') return { ...notice,
    title: text('首次购买成功', 'First purchase successful', 'Mua hàng lần đầu thành công'),
    body: text('设备已经发放到你的账户。', 'Your device has been delivered to your account.', 'Thiết bị đã được chuyển vào tài khoản của bạn.'),
    buttonLabel: text('查看我的设备', 'View my devices', 'Xem thiết bị của tôi') };
  if (eventKey === 'FIRST_WITHDRAWAL') return { ...notice,
    title: text('首次提现已到账', 'First withdrawal received', 'Đã nhận tiền rút lần đầu'),
    body: text('首笔提现已完成，有疑问可以随时找专属客服。', 'Your first withdrawal is complete. Contact support with any questions.', 'Lần rút đầu tiên đã hoàn tất. Nếu có thắc mắc, hãy liên hệ hỗ trợ riêng.'),
    buttonLabel: text('联系专属客服', 'Contact support', 'Liên hệ hỗ trợ') };
  const rank = eventKey.slice(-2);
  const title = text(`恭喜成为 ${rank} 用户`, `You've reached ${rank}`, `Bạn đã đạt ${rank}`);
  if (action.type === 'PAGE') return { ...notice, title,
    body: text('可以前往市场查看。', 'Visit the market to learn more.', 'Xem thêm tại thị trường.'),
    buttonLabel: text('查看市场', 'View market', 'Xem thị trường') };
  return { ...notice, title,
    reward: text(`${rank} 升级礼包`, `${rank} upgrade gift pack`, `Quà thăng hạng ${rank}`),
    body: text(`请联系你的专属顾问，领取 ${rank} 升级奖励。`, `Contact your dedicated advisor to claim your ${rank} upgrade reward.`, `Liên hệ cố vấn riêng để nhận phần thưởng thăng hạng ${rank}.`),
    note: text('顾问还能帮你解决设备离线、账单和资金等问题。', 'Your advisor can also help with offline devices, billing and funds.', 'Cố vấn cũng có thể hỗ trợ về thiết bị ngoại tuyến, hóa đơn và tiền.'),
    buttonLabel: text('联系专属顾问', 'Contact your advisor', 'Liên hệ cố vấn riêng') };
}

export function selectImportantNotice(state, update, locale) {
  const scene = update.importantNoticeState;
  if (!importantNoticeScenes.some(([key]) => key === scene)) return;
  const previous = state.importantNoticeSample;
  if (scene === 'reminder') update.strongReminderState = 'photo';
  else if (previous?.scene === 'reminder' && !update.strongReminderState) update.strongReminderState = 'none';
  // The template was saved while the destination was open. It is no longer available at click time.
  if (scene === 'open-error') update.genesisShowcaseState = 'hidden';
  const rows = [];
  const now = Date.now();
  state.importantNoticeSample = { scene, account: previewSelectedAccountId(state), rows };
  const add = (eventKey, action, advisorId) => {
    const created = now - (scene === 'notification' ? 8 * 86400000 : 0) + rows.length;
    const row = { noticeNo: `DEMO-${created}-${eventKey}`, eventKey, action, advisorId,
      createdAt: new Date(created).toISOString(), expiresAt: new Date(created + 7 * 86400000).toISOString(),
      status: scene === 'disabled' ? 'VOID' : scene === 'notification' ? 'EXPIRED' : 'PENDING' };
    const { category, title, body } = render(row, locale);
    if (category === 'CONGRATS') row.notification = { id: created, noticeNo: row.noticeNo, kind: 'system',
      title, body, priority: 'normal', ctaLabel: '', ctaHref: '', createdAt: created };
    rows.push(row);
  };
  if (scene === 'none') return;
  if (scene === 'review') add('PURCHASE_REVIEW', support);
  if (scene === 'review' || scene === 'purchase') add('FIRST_PURCHASE', { type: 'PAGE', route: '/pages/me/devices' });
  else if (scene === 'open-error') add('VRANK_V1', { type: 'PAGE', route: '/pages/genesis/marketplace' });
  else if (scene === 'withdrawal') add('FIRST_WITHDRAWAL', support);
  else if (scene === 'frozen') {
    state.importantNoticeSample.withdrawal = { withdrawalNo: 'WD-' + 'B303'.repeat(8), amount: 150, fee: 1, netReceive: 149,
      status: 'FROZEN', riskRoute: 'manual', at: now - 3600000 };
    add('WITHDRAWAL_FROZEN', support);
  }
  else if (scene === 'fallback') add('VRANK_V1', { type: 'IM', imTool: 'WHATSAPP', url: 'https://wa.me/00000000000' });
  else add(`VRANK_${scene.startsWith('V') ? scene : 'V1'}`, { type: 'IM', imTool: 'TELEGRAM', url: 'https://t.me/uvel_preview' }, 1);
}

export function importantNoticeRows(state, account) {
  const sample = state.importantNoticeSample;
  return sample && sample.account === account ? sample.rows : [];
}

export const importantNoticePath = /^\/api\/app\/important-notice(?:\/([^/]+)(?:\/(shown|acted))?)?$/;
export function importantNoticeResponse(state, account, [, no, report], locale) {
  const rows = importantNoticeRows(state, account);
  const now = Date.now();
  for (const row of rows) {
    if (row.status === 'PENDING' && Date.parse(row.expiresAt) <= now) row.status = 'EXPIRED';
  }
  if (report) {
    const row = rows.find(row => row.noticeNo === no);
    if (!row) throw Object.assign(new Error('IMPORTANT_NOTICE_NOT_FOUND'), { status: 404 });
    row[`${report}At`] ??= now;
    if (report === 'acted' && row.status === 'PENDING') row.status = 'ACTED';
    return null;
  }
  if (state.importantNoticeState === 'read-error') throw Object.assign(new Error('READ_FAILED'), { status: 503 });
  if (no) {
    const row = rows.find(row => row.notification && row.noticeNo === no);
    if (!row) throw Object.assign(new Error('IMPORTANT_NOTICE_NOT_FOUND'), { status: 404 });
    return { notice: state.importantNoticeState === 'disabled' ? null : render(row, locale) };
  }
  const [next] = rows.filter(row => row.status === 'PENDING').sort((a, b) =>
    Number(!!a.shownAt) - Number(!!b.shownAt) || Number(!!a.notification) - Number(!!b.notification)
    || b.createdAt.localeCompare(a.createdAt) || b.noticeNo.localeCompare(a.noticeNo));
  return { pending: next ? render(next, locale) : null };
}
