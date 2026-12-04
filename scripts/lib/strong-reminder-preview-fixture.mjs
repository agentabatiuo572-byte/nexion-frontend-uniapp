export const strongReminderPath = '/api/app/support/strong-reminder';
export const strongReminderOpenedPath = /^\/api\/app\/support\/strong-reminder\/(\d+)\/opened$/;

export const strongReminderScenes = [
  ['none', '无待查看'],
  ['photo', '本人头像 · 多行正文'],
  ['long-name', '长客服名'],
  ['no-name', '缺名'],
  ['long-link', '换行与长链接'],
  ['rebound', '换绑后原客服的提醒'],
  ['opened-clear', '点开后撤下'],
  ['opened-next', '点开后返回新提醒'],
  ['old-backend', '旧后端 · 404'],
];

export const reminderAuthor = { id: 1, name: '林悦' };
const reboundAdvisor = { id: 2, name: '周宁' };
export function strongReminderAdvisor(state) {
  if (state.strongReminderState === 'rebound') return reboundAdvisor;
  if (state.strongReminderState === 'opened-clear' || state.strongReminderState === 'opened-next') return reminderAuthor;
  return null;
}

const avatar = { assetId: '5b0f3c2e-8d4a-4c71-9e26-0a7d3f19b4c8', version: 1 };
const samples = {
  photo: { content: '您好，您的咨询已有进展。\n可以在会话里继续跟进。\n有问题也可以直接回复我。', senderAvatar: avatar },
  'long-name': { senderName: '林悦 · 亚太客户服务与设备售后咨询专席', content: '您好，我来跟进您昨天的咨询。' },
  'no-name': { senderName: null, content: '您好，您之前提交的问题已有更新。' },
  'long-link': { content: '您好，资料如下：\nhttps://example.com/support/reference/abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcdefghijklmnopqrstuvwxyz\n有问题可以直接回复。' },
  rebound: { content: '这是换绑前，原客服林悦发的提醒。', senderAvatar: avatar },
  'opened-clear': { content: '您的设备资料已整理好，可以在会话中查看。' },
  'opened-next': { content: '我在核对您的设备资料，稍后会补发结果。' },
};

function latestReminder(state) {
  let latest = null;
  for (const detail of state.supportConversations) {
    for (const message of detail.messages) {
      if (message.strongReminder && (!latest || message.id > latest.message.id)) latest = { detail, message };
    }
  }
  return latest;
}

function appendReminder(detail, nextMessageId, sample) {
  const id = nextMessageId();
  // LocalDateTime at the backend is in Asia/Shanghai. Keep the transcript and pending row identical.
  const createdAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, -1);
  const message = {
    id, createdAt, kind: 'TEXT', senderType: 'agent', senderId: reminderAuthor.id,
    senderName: reminderAuthor.name, senderAvatar: null, authorConfidence: 'VERIFIED',
    strongReminder: true, receiptStatus: 'sent', ...sample,
  };
  detail.messages.push(message);
  const header = detail.conversation;
  Object.assign(header, {
    version: header.version + 1, unreadCount: header.unreadCount + 1,
    lastMessage: message.content, lastMessageAt: message.createdAt, lastPublicMessageId: id,
  });
}

export function seedStrongReminderScene(state, nextMessageId, authorConversation) {
  const scene = state.strongReminderState;
  if (!scene || state.strongReminderSceneApplied === scene) return;
  state.strongReminderSceneApplied = scene;
  delete state.strongReminderFollowUpId;
  if (samples[scene]) {
    appendReminder(authorConversation(), nextMessageId, samples[scene]);
  } else {
    const latest = latestReminder(state);
    if (latest) advanceOpened(state, latest.message.id);
  }
}

function advanceOpened(state, messageId) {
  state.strongReminderSeenThrough = Math.max(state.strongReminderSeenThrough ?? 0, messageId);
}

export function recordStrongReminderRead(state, visibleMessages, through) {
  for (const message of visibleMessages) {
    if (message.strongReminder && message.id <= through) advanceOpened(state, message.id);
  }
}

export function strongReminderResponse(state, messageId, nextMessageId, userView) {
  if (state.strongReminderState === 'old-backend')
    throw Object.assign(new Error('HTTP_404'), { status: 404 });
  if (messageId !== undefined) {
    const target = state.supportConversations.find(detail => detail.messages.some(message => message.strongReminder && message.id === messageId));
    if (!target) throw Object.assign(new Error('SUPPORT_STRONG_REMINDER_NOT_FOUND'), { status: 404 });
    const latest = latestReminder(state);
    if (state.strongReminderState === 'opened-next' && !state.strongReminderFollowUpId && latest.message.id === messageId) {
      // A new message arrives before the opened command reads back pending.
      appendReminder(target, nextMessageId, { content: '刚收到更新：您的设备资料已核对完毕。' });
      state.strongReminderFollowUpId = target.messages.at(-1).id;
    }
    advanceOpened(state, messageId);
  }
  const latest = latestReminder(state);
  if (!latest || latest.message.id <= (state.strongReminderSeenThrough ?? 0)
    || !userView(state, latest.detail).messages.some(message => message.id === latest.message.id)) return { pending: null };
  const { id, content, createdAt, senderId, senderName, senderAvatar, authorConfidence } = latest.message;
  return { pending: { messageId: id, conversationNo: latest.detail.conversation.conversationNo,
    content, createdAt, senderId, senderName, senderAvatar, authorConfidence } };
}
