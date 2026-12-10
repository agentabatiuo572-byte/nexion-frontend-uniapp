// Local-only conversation samples; no message leaves the preview server.
import { createHash } from 'node:crypto';
import { demoAccountId, previewAccountId } from './prototype-demo-identity.mjs';
import { recordStrongReminderRead, reminderAuthor, seedStrongReminderScene, strongReminderAdvisor,
  strongReminderOpenedPath, strongReminderPath, strongReminderResponse } from './strong-reminder-preview-fixture.mjs';

const supportAccountId=state=>String(state.supportAccountId??demoAccountId);

// Keep the original account's exported sample shape. Other accounts seed their
// own conversations, commands and read markers from the same preview settings.
export function supportStateFor(state,accountId) {
  const empty=state.dataState==='empty';
  if(!empty&&accountId===supportAccountId(state))return state;
  // The empty preview starts with its own inbox and keeps messages sent in that scene.
  const key=empty?'empty:'+accountId:accountId;
  const account=(state.supportAccounts??={})[key]??={supportAccountId:accountId};
  const {messageState,dataState,supportAdvisorId}=state;
  return Object.assign(account,{messageState,dataState,supportAdvisorId});
}
const peerKey=detail=>detail.conversation.ownerAgentId?'agent:'+detail.conversation.ownerAgentId:'conversation:'+detail.conversation.conversationNo;
const clearMarker=(state,detail)=>state.supportUserClearMarkers?.find(row=>row.accountId===supportAccountId(state)&&row.peerKey===peerKey(detail));
const unassignedWelcomeScene=scene=>scene==='welcome-unassigned'||scene==='welcome-unassigned-cleared';

function reminderWriteState(state,detail,advisor=strongReminderAdvisor(state)) {
  const ownerId=detail.conversation.ownerAgentId;
  if(!advisor||!ownerId||unassignedWelcomeScene(state.messageState))return detail.writeState;
  const currentId=String(advisor.id);
  const canReply=ownerId===currentId&&detail.writeState?.canReply!==false;
  const current=state.supportConversations.find(row=>row.conversation.ownerAgentId===currentId&&row.writeState?.canReply!==false);
  return {canReply,writableConversationNo:canReply?detail.conversation.conversationNo:current?.conversation.conversationNo??null};
}

/** Project the app view only. The stored transcript remains the staff archive. */
export function supportUserView(state,detail) {
  const result=structuredClone(detail),marker=clearMarker(state,detail);
  const advisor=strongReminderAdvisor(state),ownerId=detail.conversation.ownerAgentId;
  const writeState=reminderWriteState(state,detail,advisor);
  if(writeState)result.writeState=writeState;
  if(advisor&&ownerId&&!unassignedWelcomeScene(state.messageState)){
    if(ownerId===String(advisor.id))result.conversation.ownerAgentName=advisor.name;
    else if(ownerId===String(reminderAuthor.id))result.conversation.ownerAgentName=reminderAuthor.name;
  }
  if(!marker)return result;
  result.messages=result.messages.filter(message=>message.id>marker.throughMessageId);
  const last=result.messages.at(-1);
  Object.assign(result.conversation,{userClearedThroughMessageId:marker.throughMessageId,
    lastMessage:last?.content??'',lastPublicMessageId:last?.id??0,
    unreadCount:Math.min(result.conversation.unreadCount,result.messages.filter(message=>message.senderType==='agent').length)});
  if(last)result.conversation.lastMessageAt=last.createdAt;
  if(!result.messages.some(message=>message.clientMessageId===result.clientMessageId))delete result.clientMessageId;
  if(!last||!(result.nextCursor>marker.throughMessageId)){result.nextCursor=null;result.historyTruncated=false;}
  return result;
}

// Match the live preview transport's intent tuple; versions are deliberately excluded.
const commandFingerprint=(operation,target,input)=>createHash('sha256').update(JSON.stringify([
  operation,target,input.conversationType,operation==='create'?input.openingText:input.body,input.kind||'TEXT',
])).digest('hex');
const transferSlot=(conversationNo,text)=>'sha256:'+createHash('sha256').update(`conversation-reply:${conversationNo}:text:${text}`).digest('hex');

export function restoreSupportConversationNumbers(state) {
  const accounts=[state,...Object.values(state.supportAccounts??{})];
  let sequence=Math.max(1,...accounts.flatMap(account=>[account.supportConversationSequence??0,
    ...(account.supportConversations??[]).map(detail=>detail.conversation.id)]));
  const used=new Set();
  for(const account of accounts) {
    const renamed=new Map();
    for(const detail of account.supportConversations??[]) {
      const row=detail.conversation, oldNo=row.conversationNo;
      if(used.has(oldNo)) {
        row.id=++sequence;
        row.conversationNo='DEMO-SUPPORT-'+row.id;
        renamed.set(oldNo,row.conversationNo);
        for(const command of account.supportMessageCommands??[]) {
          if(command.conversationNo!==oldNo)continue;
          const message=detail.messages.find(item=>item.clientMessageId===command.key&&item.senderType==='user');
          const input=message&&{body:message.content,kind:message.kind};
          if(input&&command.fingerprint===commandFingerprint('reply',oldNo,input))
            command.fingerprint=commandFingerprint('reply',row.conversationNo,input);
        }
      }
      used.add(row.conversationNo);
    }
    if(!renamed.size)continue;
    const number=no=>renamed.get(no)??no;
    const remapClear=result=>{
      result.conversationNos=result.conversationNos.map(number).sort();
      if(result.peerKey.startsWith('conversation:'))result.peerKey='conversation:'+number(result.peerKey.slice('conversation:'.length));
    };
    for(const detail of account.supportConversations??[])
      if(detail.writeState)detail.writeState.writableConversationNo=number(detail.writeState.writableConversationNo);
    for(const row of [...(account.supportDismissals??[]),...(account.supportMessageCommands??[])])
      row.conversationNo=number(row.conversationNo);
    for(const row of account.supportUserClearMarkers??[])remapClear(row);
    for(const row of account.supportClearCommands??[])remapClear(row.result);
    const sample=account.supportTransferSample;
    if(sample) {
      sample.conversationNo=number(sample.conversationNo);
      sample.currentNo=number(sample.currentNo);
      sample.slot=transferSlot(sample.conversationNo,sample.text);
    }
  }
  state.supportConversationSequence=sequence;
}

function restoreMessageCommands(state) {
  state.supportMessageCommands??=[];
  const known=new Set(state.supportMessageCommands.map(command=>command.key)),recovered=new Map();
  const accountId=supportAccountId(state);
  const remember=(key,fingerprint,detail)=>{
    if(typeof key!=='string'||!key||known.has(key))return;
    // Multiple legacy owners cannot authorize replay to either conversation.
    recovered.set(key,{key,accountId,fingerprint:recovered.has(key)?null:fingerprint,conversationNo:detail.conversation.conversationNo});
  };
  const isText=message=>message?.senderType==='user'&&typeof message.content==='string'
    &&(!message.kind||message.kind==='TEXT')&&!message.attachmentId;
  for(const detail of state.supportConversations) {
    const openingKey=detail.clientMessageId;
    if(openingKey) {
      const matches=detail.messages.filter(message=>message.clientMessageId===openingKey);
      // Older exports omitted the opening message's clientMessageId. Only a full
      // history beginning with an unkeyed user message can prove that original body.
      const first=detail.messages[0];
      const opening=!detail.historyTruncated&&(matches.length===1&&matches[0]===first
        ||matches.length===0&&first?.clientMessageId==null)?first:undefined;
      const conversationType=detail.conversation.conversationType?.toUpperCase();
      remember(openingKey,isText(opening)&&['SUPPORT','ADVISOR'].includes(conversationType)
        ?commandFingerprint('create',undefined,{conversationType,openingText:opening.content,kind:opening.kind}):null,detail);
    }
    for(const message of detail.messages) {
      if(message.senderType!=='user'||message.clientMessageId===openingKey)continue;
      remember(message.clientMessageId,isText(message)
        ?commandFingerprint('reply',detail.conversation.conversationNo,{body:message.content,kind:message.kind}):null,detail);
    }
  }
  state.supportMessageCommands.push(...recovered.values());
}
function replayCommand(state,key,fingerprint,accountId) {
  const saved=state.supportMessageCommands.find(command=>command.key===key);
  if(!saved)return;
  if((saved.accountId??demoAccountId)!==accountId)
    throw Object.assign(new Error('SUPPORT_COMMAND_NOT_FOUND'),{status:404});
  const detail=state.supportConversations.find(row=>row.conversation.conversationNo===saved.conversationNo);
  if(!saved.fingerprint||saved.fingerprint!==fingerprint)
    throw Object.assign(new Error('消息请求标识已被使用'),{status:409});
  if(!detail)throw Object.assign(new Error('演示会话不存在'),{status:404});
  return detail;
}

function prepareMessageIds(state) {
  // nx_conversation_message.id is a table-wide AUTO_INCREMENT primary key.
  // Keep the high-water mark in exported state even when a scenario replaces messages.
  let sequence=state.supportMessageSequence||0;
  for(const detail of state.supportConversations) {
    sequence=Math.max(sequence,detail.conversation.lastPublicMessageId||0,detail.nextCursor||0);
    for(const message of detail.messages)sequence=Math.max(sequence,message.id);
  }
  for(const marker of state.supportDismissals||[])sequence=Math.max(sequence,marker.throughMessageId);
  for(const marker of state.supportUserClearMarkers||[])sequence=Math.max(sequence,marker.throughMessageId);
  state.supportMessageSequence=sequence;
  const nextId=()=>++state.supportMessageSequence;
  const used=new Set();
  // Legacy exports used IDs local to each conversation. Keep the oldest owner's IDs;
  // move a colliding message and any following lower IDs together to preserve cursors.
  for(const detail of [...state.supportConversations].sort((a,b)=>a.conversation.id-b.conversation.id)) {
    const remapped=new Map();
    let previous=0;
    for(const message of detail.messages) {
      const oldId=message.id;
      if(used.has(oldId)||oldId<=previous) {
        message.id=nextId();
        remapped.set(oldId,message.id);
      }
      used.add(message.id);
      previous=message.id;
    }
    // A saved boundary can outlive its exact message after a scenario replacement.
    const boundary=(id,exclusive=false)=>{
      let mapped=remapped.get(id)??id;
      if(id!=null)for(const [oldId,newId] of remapped) {
        if(oldId<id||!exclusive&&oldId===id)mapped=Math.max(mapped,newId+(exclusive?1:0));
      }
      return mapped;
    };
    detail.conversation.lastPublicMessageId=boundary(detail.conversation.lastPublicMessageId);
    detail.nextCursor=boundary(detail.nextCursor,true);
    for(const marker of state.supportDismissals||[]) {
      if(marker.conversationNo===detail.conversation.conversationNo)marker.throughMessageId=boundary(marker.throughMessageId);
    }
  }
  return nextId;
}

function addTransferSample(state, nextConversationId, nextMessageId, now) {
  const currentId=nextConversationId();
  const oldId=nextConversationId();
  const currentNo='DEMO-SUPPORT-'+currentId;
  const conversationNo='DEMO-SUPPORT-'+oldId;
  const makeDetail=(id, number, agentId, agentName, content, canReply, createdAt)=> {
    const message={id:nextMessageId(),senderType:'agent',senderName:agentName,content,createdAt,receiptStatus:'sent'};
    return {conversation:{id,conversationNo:number,conversationType:'advisor',status:'OPEN',version:1,
      ownerAgentId:agentId,ownerAgentName:agentName,lastMessage:content,lastMessageAt:createdAt,lastPublicMessageId:message.id,unreadCount:0},
      messages:[message],writeState:{canReply,writableConversationNo:currentNo},historyTruncated:false,nextCursor:null};
  };
  const old=makeDetail(oldId,conversationNo,'2','演示旧客服','这是转接前的客服会话。',false,new Date(Date.parse(now)-60000).toISOString());
  const current=makeDetail(currentId,currentNo,String(state.supportAdvisorId??1),'演示当前客服','你好，我来继续跟进。',true,now);
  state.supportConversations.push(old,current);
  const text='请帮我继续核对这笔订单。';
  const slot=transferSlot(conversationNo,text);
  state.supportTransferSample={conversationNo,currentNo,key:'support-conversation-reply-preview-transfer-'+oldId,text,slot,accountId:supportAccountId(state)};
}

export function setTransferSampleOutcome(state, outcome) {
  const sample=state.supportTransferSample;
  if(state.messageState!=='transferred'||!sample||sample.committed||sample.rejected)return;
  state.supportReadbackState=outcome;
  if(outcome==='rejected') { sample.rejected=true;return; }
  if(!['sent','cleared'].includes(outcome))return;
  const detail=state.supportConversations.find(row=>row.conversation.conversationNo===sample.conversationNo);
  if(!detail)return;
  const nextId=prepareMessageIds(state), createdAt=new Date().toISOString();
  const message={id:nextId(),senderType:'user',clientMessageId:sample.key,content:sample.text,createdAt,receiptStatus:'sent'};
  detail.messages.push(message);
  if(outcome==='cleared') {
    (state.supportUserClearMarkers??=[]).push({accountId:supportAccountId(state),scope:'USER_VIEW',userScopeCleared:true,
      peerKey:peerKey(detail),throughMessageId:message.id,conversationNos:[sample.conversationNo]});
    detail.messages.push({id:nextId(),senderType:'agent',senderName:detail.conversation.ownerAgentName,
      content:'清空后的新备注。',createdAt,receiptStatus:'sent'});
  }
  const last=detail.messages.at(-1);
  Object.assign(detail.conversation,{version:detail.conversation.version+1,lastMessage:last.content,lastMessageAt:createdAt,lastPublicMessageId:last.id});
  state.supportMessageCommands.push({key:sample.key,accountId:sample.accountId,conversationNo:sample.conversationNo,
    fingerprint:commandFingerprint('reply',sample.conversationNo,{body:sample.text})});
  sample.committed=true;
}

export function supportDemo(url,locale,state,request) {
  const root='/api/app/support',p=url.pathname;
  if(!p.startsWith(root))return undefined;
  const senderAccountId=request.accountId??(request.headers
    ? previewAccountId(state,request.headers()) : supportAccountId(state));
  if(!senderAccountId)throw Object.assign(new Error('AUTH_REQUIRED'),{status:401});
  const preview=state;
  state=supportStateFor(state,senderAccountId);
  const nextConversationId=()=>{
    preview.supportConversationSequence=1+Math.max(1,preview.supportConversationSequence??0,
      ...Object.values(preview.supportAccounts??{}).map(account=>account.supportConversationSequence??0));
    return preview.supportConversationSequence;
  };
  const method=request.method(),input=method==='GET'?{}:request.postDataJSON(),now=new Date().toISOString();
  const scenario=state.messageState||'normal';
  const unassignedWelcome=unassignedWelcomeScene(scenario);
  const advisor=strongReminderAdvisor(state);
  const currentAdvisorId=advisor?.id??state.supportAdvisorId??1;
  const text=(zh,en,vi)=>locale==='zh'?zh:locale==='vi'?vi:en;
  // B16 registration welcome: one copy per language, the same for every new account.
  const welcome=text('你好，欢迎加入 UVEL！设备、收益或充值提现有任何问题，直接在这里给我们留言，我们会尽快回复你。','Hi, welcome to UVEL! If you have any questions about your devices, earnings, deposits or withdrawals, just message us here and we\'ll get back to you soon.','Xin chào, chào mừng bạn đến với UVEL! Nếu bạn có câu hỏi về thiết bị, thu nhập, nạp hoặc rút tiền, hãy nhắn cho chúng tôi tại đây, chúng tôi sẽ phản hồi sớm nhất.');
  if(p===root+'/advisor'&&unassignedWelcome)return {assignmentId:null,currentAdvisorId:null,currentAdvisorName:null,assignmentState:'UNBOUND',availability:'UNBOUND'};
  if(p===root+'/advisor')return {assignmentId:1,currentAdvisorId,
    currentAdvisorName:advisor?.name??'Demo advisor',assignmentState:'ASSIGNED',availability:'BUSY'};
  const management=()=>({clearUserHistory:true,
    clearedPeers:(state.supportUserClearMarkers||[]).filter(row=>row.accountId===supportAccountId(state)).map(({accountId,...marker})=>structuredClone(marker))});
  if(p===root+'/conversation-management'&&scenario!=='welcome-unassigned-cleared')return management();
  if(p===root+'/attachments/policy')return {available:false,allowedMimeTypes:[],maxBytes:null,maxPixels:null,ttlSeconds:null,unavailableReason:text('演示暂不上传附件','Attachments are unavailable in this demo','Bản mẫu chưa hỗ trợ tệp đính kèm')};
  const advisorEntryEnabled=preview.messageCenterState!=='advisor-unavailable';
  if(p===root+'/conversation-categories')return [{type:'advisor',enabled:advisorEntryEnabled},{type:'support',enabled:advisorEntryEnabled},{type:'ai',enabled:false}];
  if(state.supportConversations==null&&state.dataState==='empty') {
    state.supportConversations=[];
    state.supportScenario=scenario;
  }
  if(state.supportConversations==null) {
    // The demo account's advisor conversation opens with the registration welcome.
    const content=welcome;
    // Replacement scenarios start directly at message 1, retaining their existing pages.
    const messages=['history','timeline','receipts'].includes(scenario)?[]:[{id:1,senderType:'agent',senderName:'Demo support',content,createdAt:now}];
    const id=state===preview?1:nextConversationId();
    state.supportConversations=[{conversation:{id,conversationNo:'DEMO-SUPPORT-'+id,conversationType:'advisor',status:'OPEN',version:1,ownerAgentId:'1',ownerAgentName:'Demo support',unreadCount:1,lastMessage:content,lastMessageAt:now,lastPublicMessageId:messages.length},messages,historyTruncated:false,nextCursor:null}];
  }
  // These legacy DEMO rows were all authored for the one demo advisor. Retain
  // their cids/messages and add its identity; never infer identity from a name.
  for(const detail of state.supportConversations)if(detail.conversation.ownerAgentId===undefined
      &&/^DEMO-SUPPORT-\d+$/.test(detail.conversation.conversationNo))detail.conversation.ownerAgentId='1';
  preview.supportConversationSequence=Math.max(preview.supportConversationSequence??0,...state.supportConversations.map(row=>row.conversation.id));
  const nextMessageId=prepareMessageIds(state);
  // Recover before a user-selected scenario can replace the source messages.
  // Only completed intent hashes are exported; no timers, promises or extra body copies.
  restoreMessageCommands(state);
  // Every receipt here is an explicit server fixture, never inferred by the UI.
  if(state.supportScenario!==scenario&&state.supportConversations.length) {
    if(scenario!=='transferred'&&state.supportTransferSample) {
      const {conversationNo,currentNo,key}=state.supportTransferSample;
      state.supportConversations=state.supportConversations.filter(row=>![conversationNo,currentNo].includes(row.conversation.conversationNo));
      state.supportMessageCommands=state.supportMessageCommands.filter(command=>command.key!==key);
      state.supportUserClearMarkers=state.supportUserClearMarkers?.filter(marker=>!marker.conversationNos.includes(conversationNo));
      delete state.supportTransferSample;
      state.supportReadbackState='missing';
    }
    // Leaving the BUG-864 sample drops its waiting support conversation; the linked one stays with the demo advisor.
    if(scenario!=='unassigned-link'&&state.supportUnassignedLinkSample) {
      state.supportConversations=state.supportConversations.filter(row=>row.conversation.conversationNo!==state.supportUnassignedLinkSample);
      delete state.supportUnassignedLinkSample;
    }
    const detail=state.supportConversations[0];
    // Transferred with no writable successor: the thread is read-only and the user starts a new conversation.
    if(scenario==='transferred-restart')detail.writeState={canReply:false,writableConversationNo:null};
    else delete detail.writeState;
    // Leaving the unassigned welcome returns the conversation to the demo advisor.
    if(!unassignedWelcome&&!detail.conversation.ownerAgentId)Object.assign(detail.conversation,{ownerAgentId:'1',ownerAgentName:'Demo support'});
    state.supportHistory=['history','timeline'].includes(scenario)||scenario==='incoming'&&state.supportHistory;
    if(['history','timeline'].includes(scenario)) {
      detail.messages=Array.from({length:24},(_,index)=>({id:nextMessageId(),senderType:index%2?'user':'agent',content:text('第'+(index+1)+'条历史消息。这里保留设备查询与服务沟通的完整内容，方便检查长正文换行。','History message '+(index+1)+'. The full device and service discussion remains available for checking long text wrapping.','Tin nhắn lịch sử '+(index+1)+'. Nội dung đầy đủ về thiết bị và hỗ trợ được giữ lại để kiểm tra văn bản dài.'),createdAt:new Date(Date.now()-(25-index)*60000).toISOString(),receiptStatus:index%2?'read':'sent'}));
      detail.messages[19]={...detail.messages[19],kind:'IMAGE',attachmentId:'demo-image',content:'',senderType:'agent'};
      detail.messages[21]={...detail.messages[21],kind:'SKU',skuId:'stellarbox-s1',skuName:'UVELBox S1',targetAvailability:'AVAILABLE',senderType:'agent',content:'UVELBox S1'};
      if(scenario==='timeline') {
        const today=new Date();today.setHours(0,0,0,0);
        const at=(days,hours,minutes)=>{const date=new Date(today);date.setDate(date.getDate()+days);date.setHours(hours,minutes,0,0);return date.toISOString();};
        const minutes=[1,2,7,9,10,11,16,17];
        detail.messages.forEach((message,index)=>{
          message.createdAt=index<8?at(-3,23,45+index):index<16?at(-2,23,52+index-8):at(-1,0,minutes[index-16]);
        });
        // Keep one adjacent pair 1ms below the threshold as well as the exact
        // 24-hour pair below, so the real preview exposes both boundary cases.
        detail.messages[8].createdAt = new Date(new Date(detail.messages[7].createdAt).getTime() + 86_399_999).toISOString();
        detail.messages[23].createdAt = new Date(new Date(detail.messages[22].createdAt).getTime() + 86_400_000).toISOString();
        const previousYear=new Date(today);previousYear.setFullYear(previousYear.getFullYear()-1,11,31);previousYear.setHours(10,0,0,0);
        detail.messages[0].createdAt=previousYear.toISOString();
      }
      Object.assign(detail.conversation,{unreadCount:2,lastMessage:detail.messages.at(-1).content,lastMessageAt:detail.messages.at(-1).createdAt,lastPublicMessageId:detail.messages.at(-1).id});
    } else if(scenario==='receipts') {
      const samples=[
        ['agent',text('你好，请问需要什么帮助？','Hello, how can I help?','Xin chào, bạn cần hỗ trợ gì?'),'read'],
        ['user',text('请帮我确认设备状态。','Please check my device status.','Vui lòng kiểm tra trạng thái thiết bị.'),'read'],
        ['agent',text('设备运行正常。详细记录可以在设备页面查看。','Your device is running normally. Details are available on the device page.','Thiết bị đang hoạt động bình thường. Bạn có thể xem chi tiết trên trang thiết bị.'),'sent'],
        ['system',text('会话已连接','Conversation connected','Đã kết nối hội thoại'),null],
        ['agent',text('这条消息未提供回执。','No receipt was provided for this message.','Tin nhắn này không có thông tin xác nhận.'),null],
        ['user',text('谢谢，我稍后查看。','Thank you. I will check shortly.','Cảm ơn, tôi sẽ kiểm tra sau.'),'sent'],
      ];
      detail.messages=samples.map(([senderType,content,receiptStatus],index)=>({id:nextMessageId(),senderType,content,createdAt:new Date(Date.now()-(samples.length-index)*60000).toISOString(),...(receiptStatus?{receiptStatus}:{}),...(senderType==='agent'?{senderName:'Demo support'}:{})}));
      Object.assign(detail.conversation,{unreadCount:2,lastMessage:detail.messages.at(-1).content,lastMessageAt:detail.messages.at(-1).createdAt,lastPublicMessageId:detail.messages.at(-1).id});
    } else if(scenario==='incoming') {
      const lastUser=detail.messages.filter(item=>item.senderType==='user').at(-1);if(lastUser)lastUser.receiptStatus='read';
      const id=nextMessageId();
      const content=text('已收到你的消息，我会继续跟进。','I have received your message and will follow up.','Tôi đã nhận được tin nhắn và sẽ tiếp tục hỗ trợ.');
      detail.messages.push({id,senderType:'agent',senderName:'Demo support',content,createdAt:now,receiptStatus:'sent'});
      Object.assign(detail.conversation,{unreadCount:detail.conversation.unreadCount+1,lastMessage:content,lastMessageAt:now,lastPublicMessageId:id});
    } else if(scenario==='author-photo') {
      // Verified messages from owner 1 carry its avatar reference; the photo is served by the preview server.
      const author={senderId:1,authorConfidence:'VERIFIED',senderAvatar:{assetId:'5b0f3c2e-8d4a-4c71-9e26-0a7d3f19b4c8',version:1},senderName:'Demo support'};
      const samples=[
        ['agent',text('你好，我是你的专属客服，有问题随时找我。','Hi, I am your dedicated advisor. Reach out any time.','Xin chào, tôi là cố vấn riêng của bạn. Cứ liên hệ khi cần nhé.')],
        ['user',text('好的，谢谢。','Great, thanks.','Vâng, cảm ơn.')],
        ['agent',text('设备有任何异常，我会第一时间通知你。','I will let you know right away if anything changes on your device.','Nếu thiết bị có gì bất thường, tôi sẽ báo bạn ngay.')],
      ];
      detail.messages=samples.map(([senderType,content],index)=>({id:nextMessageId(),senderType,content,createdAt:new Date(Date.now()-(samples.length-index)*60000).toISOString(),...(senderType==='agent'?author:{receiptStatus:'read'})}));
      Object.assign(detail.conversation,{unreadCount:1,lastMessage:detail.messages.at(-1).content,lastMessageAt:detail.messages.at(-1).createdAt,lastPublicMessageId:detail.messages.at(-1).id});
    } else if(scenario==='recommendations') {
      // Console-sent SKU/LINK messages: product and page links, a custom text
      // without the product name, and one recommendation that is no longer available.
      const product=text('推荐商品：','Recommended: ','Gợi ý sản phẩm: '),view=text('查看：','View: ','Xem: ');
      const samples=[
        {content:text('根据你的预算，给你推荐下面的设备和入口。','Based on your budget, here are a device and a few pages to look at.','Dựa trên ngân sách của bạn, đây là thiết bị và vài trang nên xem.')},
        {kind:'SKU',content:product+'UVELRack P1',skuId:'stellarrack-p1',skuName:'UVELRack P1',targetAvailability:'AVAILABLE'},
        {kind:'SKU',content:text('入门首选，回本更快','A good first device that pays back sooner','Lựa chọn khởi đầu, hoàn vốn nhanh hơn'),skuId:'stellarbox-s1',skuName:'UVELBox S1',targetAvailability:'AVAILABLE'},
        {kind:'LINK',content:view+text('首页','Home','Trang chủ'),linkTarget:{type:'HOME',params:{}},targetAvailability:'AVAILABLE'},
        {kind:'LINK',content:view+text('钱包','Wallet','Ví'),linkTarget:{type:'WALLET',params:{}},targetAvailability:'AVAILABLE'},
        {kind:'LINK',content:view+text('在线客服','Live support','Hỗ trợ trực tuyến'),linkTarget:{type:'SUPPORT',params:{}},targetAvailability:'AVAILABLE'},
        {kind:'SKU',content:product+'UVELBox Pro',skuId:'stellarbox-pro',skuName:'UVELBox Pro',targetAvailability:'UNAVAILABLE'},
        {senderType:'user',content:text('好的，我看看。','Thanks, I will take a look.','Cảm ơn, tôi sẽ xem.'),receiptStatus:'read'},
      ];
      const agent={senderType:'agent',senderName:'Demo support'};
      detail.messages=samples.map((row,index)=>({id:nextMessageId(),...(row.senderType?{}:agent),createdAt:new Date(Date.now()-(samples.length-index)*60000).toISOString(),...row}));
      Object.assign(detail.conversation,{unreadCount:1,lastMessage:detail.messages.at(-1).content,lastMessageAt:detail.messages.at(-1).createdAt,lastPublicMessageId:detail.messages.at(-1).id});
    } else if(scenario==='agent-switch') {
      // B15: the server writes AGENT_SWITCH in the same transaction as the new agent's first message.
      // It carries only the new agent's display name (or none) and never moves the list preview or unread count.
      const demo='Demo support',next='Lin Yue';
      const samples=[
        ['agent',demo,text('你好，请问需要什么帮助？','Hello, how can I help?','Xin chào, bạn cần hỗ trợ gì?'),'read'],
        ['user',null,text('我的设备今天收益没有更新。','My device earnings did not update today.','Thu nhập thiết bị hôm nay chưa cập nhật.'),'read'],
        ['switch',next,null],
        ['agent',next,text('你好，我来继续跟进这个问题。','Hi, I will follow up on this for you.','Xin chào, tôi sẽ tiếp tục hỗ trợ vấn đề này.'),'read'],
        ['user',null,text('好的，谢谢。','Great, thanks.','Vâng, cảm ơn.'),'read'],
        ['switch',null,''],
        ['agent',demo,text('已核对完成，收益已恢复更新。','Checked. Your earnings are updating again.','Đã kiểm tra xong, thu nhập đã cập nhật trở lại.'),'sent'],
      ];
      detail.messages=samples.map(([type,senderName,content,receiptStatus],index)=>{
        // A switch row shares the timestamp of the agent message committed with it.
        const createdAt=new Date(Date.now()-(samples.length-index-(type==='switch'?1:0))*60000).toISOString();
        if(type==='switch')return {id:nextMessageId(),senderType:'system',kind:'AGENT_SWITCH',...(senderName?{senderName}:{}),content,createdAt};
        return {id:nextMessageId(),senderType:type,content,createdAt,receiptStatus,...(senderName?{senderName}:{})};
      });
      const last=detail.messages.at(-1);
      Object.assign(detail.conversation,{unreadCount:1,lastMessage:last.content,lastMessageAt:last.createdAt,lastPublicMessageId:last.id});
    } else if(unassignedWelcome||scenario==='welcome-assigned') {
      // Just registered: the welcome is the account's only message, in a fresh
      // conversation so no earlier history merges in. Unassigned accounts get it
      // with no author (the server projects the owner as 待分配).
      const advisor='Demo advisor',assigned=scenario==='welcome-assigned';
      const id=nextConversationId();
      const message={id:nextMessageId(),senderType:'agent',kind:'TEXT',content:welcome,createdAt:now,...(assigned?{senderId:1,authorConfidence:'VERIFIED',senderName:advisor}:{})};
      const conversationNo='DEMO-SUPPORT-'+id;
      state.supportConversations=[{conversation:{id,conversationNo,conversationType:'advisor',status:'OPEN',version:1,
        ownerAgentId:assigned?'1':null,ownerAgentName:assigned?advisor:'待分配',unreadCount:1,lastMessage:welcome,lastMessageAt:now,lastPublicMessageId:message.id},
        messages:[message],historyTruncated:false,nextCursor:null}];
      if(scenario==='welcome-unassigned-cleared') {
        (state.supportUserClearMarkers??=[]).push({accountId:supportAccountId(state),scope:'USER_VIEW',userScopeCleared:true,
          peerKey:'conversation:'+conversationNo,throughMessageId:message.id,conversationNos:[conversationNo]});
      }
    } else if(scenario==='unassigned-link') {
      // BUG-864: the server's Chinese defaults. An ongoing support conversation with no agent
      // carries the owner name 待分配; a LINK sent without text carries the body 打开链接.
      const at=minutes=>new Date(Date.now()-minutes*60000).toISOString(),agent={senderType:'agent',senderName:'Demo support'};
      const greeting={id:nextMessageId(),...agent,content:text('你好，点下面的入口回到首页查看今天的收益。','Hi, use the link below to go back to Home and check today\'s earnings.','Xin chào, bấm vào liên kết bên dưới để về trang chủ xem thu nhập hôm nay.'),createdAt:at(3)};
      const link={id:nextMessageId(),...agent,kind:'LINK',content:'打开链接',linkTarget:{type:'HOME',params:{}},targetAvailability:'AVAILABLE',createdAt:at(2)};
      const question={id:nextMessageId(),senderType:'user',content:text('充值还没到账，请帮我看一下。','My deposit has not arrived yet, please check.','Khoản nạp của tôi chưa về, vui lòng kiểm tra giúp.'),createdAt:at(5),receiptStatus:'sent'};
      const assignedId=nextConversationId(),waitingId=nextConversationId();
      state.supportUnassignedLinkSample='DEMO-SUPPORT-'+waitingId;
      state.supportConversations=[
        {conversation:{id:assignedId,conversationNo:'DEMO-SUPPORT-'+assignedId,conversationType:'advisor',status:'OPEN',version:1,ownerAgentId:'1',ownerAgentName:'Demo support',
          unreadCount:1,lastMessage:link.content,lastMessageAt:link.createdAt,lastPublicMessageId:link.id},messages:[greeting,link],historyTruncated:false,nextCursor:null},
        {conversation:{id:waitingId,conversationNo:'DEMO-SUPPORT-'+waitingId,conversationType:'support',status:'OPEN',version:1,ownerAgentId:null,ownerAgentName:'待分配',
          unreadCount:0,lastMessage:question.content,lastMessageAt:question.createdAt,lastPublicMessageId:question.id},messages:[question],historyTruncated:false,nextCursor:null},
      ];
    } else if(scenario==='transferred') addTransferSample(state,nextConversationId,nextMessageId,now);
    else detail.conversation.unreadCount=scenario==='long-count'?1298:scenario==='read'?0:1;
    detail.conversation.version++;
    state.supportScenario=scenario;
  }
  if(p===root+'/conversation-management')return management();
  state.supportDismissals??=[];
  seedStrongReminderScene(state,nextMessageId,()=>{
    const authorId=String(reminderAuthor.id);
    const existing=state.supportConversations.find(detail=>detail.conversation.ownerAgentId===authorId&&detail.conversation.status==='OPEN');
    if(existing)return existing;
    const id=nextConversationId();
    const detail={conversation:{id,conversationNo:'DEMO-SUPPORT-'+id,conversationType:'advisor',status:'OPEN',
      version:1,ownerAgentId:authorId,ownerAgentName:reminderAuthor.name,unreadCount:0},messages:[],historyTruncated:false,nextCursor:null};
    state.supportConversations.push(detail);
    return detail;
  });
  const opened=method==='POST'&&strongReminderOpenedPath.exec(p);
  if((method==='GET'&&p===strongReminderPath)||opened){
    if(preview.strongReminderState==='old-backend'&&state!==preview)
      throw Object.assign(new Error('HTTP_404'),{status:404});
    return strongReminderResponse(state,opened?Number(opened[1]):undefined,nextMessageId,supportUserView);
  }
  if(p===root+'/conversation-dismissals')return state.supportDismissals;
  if(p===root+'/tickets/cursor')return {records:[],pageSize:100,total:0};
  if(p===root+'/conversations/cursor') {
    const records=!advisorEntryEnabled?[]:state.supportConversations.map(item=>supportUserView(state,item).conversation)
      .filter(row=>row.userClearedThroughMessageId==null||row.lastPublicMessageId>row.userClearedThroughMessageId);
    return {records,pageSize:100,total:records.length};
  }
  if(p===root+'/conversations'&&method==='POST') {
    const fingerprint=commandFingerprint('create',undefined,input);
    const existing=replayCommand(state,input.clientMessageId,fingerprint,senderAccountId);if(existing)return supportUserView(state,existing);
    // Without an advisor (unassigned welcome) the message continues the waiting, ownerless conversation.
    const ownerAgentId=unassignedWelcome?null:String(currentAdvisorId),messageId=nextMessageId();
    let detail=state.supportConversations.filter(row=>row.conversation.ownerAgentId===ownerAgentId)
      .sort((a,b)=>b.conversation.id-a.conversation.id)[0];
    const message={id:messageId,clientMessageId:input.clientMessageId,senderType:'user',content:input.openingText,createdAt:now,receiptStatus:'sent'};
    if(detail) {
      detail.messages.push(message);
      Object.assign(detail.conversation,{status:'OPEN',version:detail.conversation.version+1,lastMessage:input.openingText,lastMessageAt:now,lastPublicMessageId:messageId});
    } else {
      const id=nextConversationId();
      const ownerAgentName=ownerAgentId?advisor?.name??'Demo support':'待分配';
      detail={clientMessageId:input.clientMessageId,conversation:{id,conversationNo:'DEMO-SUPPORT-'+id,conversationType:input.conversationType.toLowerCase(),status:'OPEN',version:1,ownerAgentId,ownerAgentName,unreadCount:0,lastMessage:input.openingText,lastMessageAt:now,lastPublicMessageId:messageId},messages:[message],historyTruncated:false,nextCursor:null};
      state.supportConversations.unshift(detail);
    }
    state.supportMessageCommands.push({key:input.clientMessageId,fingerprint,accountId:senderAccountId,conversationNo:detail.conversation.conversationNo});
    return supportUserView(state,detail);
  }
  const match=p.match(/^\/api\/app\/support\/conversations\/(DEMO-SUPPORT-\d+)(?:\/(read|replies|dismiss))?$/);
  if(match) {
    if(method==='DELETE'&&!match[2]) {
      const headers=request.headers?.()||{},key=headers['idempotency-key']||headers['Idempotency-Key'];
      if(typeof key!=='string'||key.length<8||input.scope!=='USER_VIEW'||!Array.isArray(input.conversationIds)
          ||!input.conversationIds.length||new Set(input.conversationIds).size!==input.conversationIds.length
          ||!input.expectedVersions||typeof input.peerKey!=='string')
        throw Object.assign(new Error('清空请求无效'),{status:400});
      const fingerprint=createHash('sha256').update(JSON.stringify([match[1],input])).digest('hex');
      const accountId=supportAccountId(state);
      const replay=state.supportClearCommands?.find(row=>row.accountId===accountId&&row.key===key);
      if(replay) {
        if(replay.fingerprint!==fingerprint)throw Object.assign(new Error('清空请求标识已被使用'),{status:409});
        return structuredClone(replay.result);
      }
      const members=state.supportConversations.filter(row=>peerKey(row)===input.peerKey);
      const ids=members.map(row=>row.conversation.conversationNo).sort();
      const visible=members.filter(row=>!clearMarker(state,row)||supportUserView(state,row).messages.length);
      if(!input.conversationIds.includes(match[1])||input.conversationIds.some(id=>!ids.includes(id))
          ||visible.some(row=>!input.conversationIds.includes(row.conversation.conversationNo))
          ||members.some(row=>input.conversationIds.includes(row.conversation.conversationNo)
            &&input.expectedVersions[row.conversation.conversationNo]!==row.conversation.version))
        throw Object.assign(new Error('会话已更新，请刷新后重试'),{status:409});
      const throughMessageId=Math.max(0,...members.flatMap(row=>row.messages.map(message=>message.id)),
        ...members.map(row=>row.conversation.lastPublicMessageId??0),
        ...members.map(row=>clearMarker(state,row)?.throughMessageId??0));
      const result={scope:'USER_VIEW',userScopeCleared:true,peerKey:input.peerKey,throughMessageId,conversationNos:ids};
      state.supportUserClearMarkers=(state.supportUserClearMarkers||[])
        .filter(row=>row.accountId!==accountId||row.peerKey!==input.peerKey).concat({accountId,...result});
      (state.supportClearCommands??=[]).push({accountId,key,fingerprint,result});
      state.supportScenario=scenario;
      return structuredClone(result);
    }
    const detail=state.supportConversations.find(item=>item.conversation.conversationNo===match[1]);
    if(!detail)throw Object.assign(new Error('演示会话不存在'),{status:404});
    if(match[2]==='read'){
      detail.conversation.unreadCount=0;
      recordStrongReminderRead(state,supportUserView(state,detail).messages,input.lastSeenMessageId);
    }
    if(match[2]==='dismiss') {const marker={conversationNo:match[1],throughMessageId:input.throughMessageId};state.supportDismissals=state.supportDismissals.filter(item=>item.conversationNo!==match[1]).concat(marker);return marker;}
    if(match[2]==='replies') {
      const fingerprint=commandFingerprint('reply',match[1],input);
      if(!replayCommand(state,input.clientMessageId,fingerprint,senderAccountId)) {
        if(reminderWriteState(state,detail,advisor)?.canReply===false)
          throw Object.assign(new Error('CONVERSATION_PEER_CHANGED'),{status:409});
        const id=nextMessageId();detail.messages.push({id,clientMessageId:input.clientMessageId,senderType:'user',content:input.body,createdAt:now,receiptStatus:'sent'});
        Object.assign(detail.conversation,{version:detail.conversation.version+1,lastMessage:input.body,lastMessageAt:now,lastPublicMessageId:id});
        state.supportMessageCommands.push({key:input.clientMessageId,fingerprint,accountId:senderAccountId,conversationNo:match[1]});
      }
    }
    const result=supportUserView(state,detail);
    if(state.supportHistory) {
      const cursor=Number(url.searchParams.get('beforeMessageId'))||Infinity;
      const available=result.messages.filter(item=>item.id<cursor);result.messages=available.slice(-8);
      result.historyTruncated=available.length>8;result.nextCursor=result.historyTruncated?result.messages[0].id:null;
    }
    return result;
  }
}
