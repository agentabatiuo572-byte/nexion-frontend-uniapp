// Loopback preview only. OAuth handoff/receipt model ported from App e1e96526,
// c44d6526 scripts/oauth-provider.h5.e2e.mjs; no real provider or SMS is contacted.
// Binding, the linked list and sign-in share one identity table (App e6401a36f, 2c70f8293).
import { randomBytes } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { isResetPasswordOk } from '../../src/auth/password-rules.ts';
import { changeDemoPassword, demoAccountPasswordMatches, demoSecurityAccount } from './prototype-demo-account.mjs';
import { createSignInDemo, demoExistingUser as existing, findDemoSignInUser } from './prototype-demo-sign-in.mjs';
import { clearPreviewAccessToken, demoReferralBuyer, issuePreviewAccessToken, previewAccountId } from './prototype-demo-identity.mjs';

export const authDemoDefaults = {authState:'signed-in',oauthState:'signup',registrationState:'normal',phoneBindingState:'normal',savedAttemptState:'none'};
export const authDemoOptions = {
  authState:[['signed-in','已登录'],['signed-out','未登录（验证登录/注册）']],
  oauthState:[
    ['signup','第三方新账号'],
    ['existing','第三方已有账号（按绑定关系；Google/Telegram 需验证码 123456）'],
    ['lost-unissued','complete 丢失且过期：未签发'],
    ['lost-issued','complete 回包丢失且过期：已签发，恢复暂时不可用'],
    ['invite-required-retry','新身份 · 原授权重试确认缺码'],
    ['invite-refused','授权后邀请码被拒'],
    ['device-limit','第三方注册设备上限'],
    ['ip-limit','第三方注册 IP 上限'],
    ['start-failed','发起授权失败'],
  ],
  savedAttemptState:[['none','无旧尝试'],['legacy-empty','旧空安装 ID：恢复已签发会话'],['storage-cleared','旧浏览器 ID：恢复已签发会话'],['registration','手机号注册恢复']],
  phoneBindingState:[['normal','正常绑定（验证码 123456）'],['captcha','绑定发码需滑块'],['used','手机号已被使用']],
  registrationState:[['normal','正常注册（每次发码需滑块）'],['captcha','发码需滑块'],['captcha-invalid','发码 ticket 无效后重新验证'],['device-limit','注册设备上限'],['ip-limit','注册 IP 上限']],
};

const demoSponsors = new Map([
  ['NX8K2M4Q', { kind: 'USER', displayName: 'M•••', vRank: 'V3' }],
  ['CS7K4MPQ', { kind: 'ADVISOR', displayName: 'L•••', vRank: null }],
]);
export const demoRegistrationSponsor = code => demoSponsors.get(code);
const availableGiftReceipt = {
  sponsorCode: null, sponsorDisplayName: null, sourceEnvironment: 'PRODUCTION',
  giftStatus: 'PENDING_REVIEW', giftUsdt: 5, giftNex: 20,
};

// Small generated PNGs keep the slider fixture visible without image downloads.
function png(width,height,pixel) {
  const crc=bytes=>{let n=0xffffffff;for(const b of bytes){n^=b;for(let i=0;i<8;i++)n=n&1?(n>>>1)^0xedb88320:n>>>1;}return (n^0xffffffff)>>>0;};
  const chunk=(name,data)=>{const type=Buffer.from(name),size=Buffer.alloc(4),sum=Buffer.alloc(4);size.writeUInt32BE(data.length);sum.writeUInt32BE(crc(Buffer.concat([type,data])));return Buffer.concat([size,type,data,sum]);};
  const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=2;
  const rows=Buffer.alloc(height*(1+width*3));
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)pixel(x,y).forEach((v,c)=>rows[y*(1+width*3)+1+x*3+c]=v);
  return 'data:image/png;base64,'+Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))]).toString('base64');
}
const background=png(300,150,(x,y)=>x>=150&&x<190&&y>=55&&y<95?[15,20,30]:[40+Math.floor(x/5),65+Math.floor(y/4),100]);
const piece=png(40,40,()=>[198,255,58]);

const MODELLED_AUTH=/^\/auth\/users\/(refresh|logout|session\/discard|login|register|login\/attempts\/[^/]+\/recover|(register|login|password-reset)\/otp\/(send|verify|complete)|oauth\/provider\/(available|linked|start|authorize\/[^/]+|preview-approve|status|complete|link))$/;

// Google and Telegram start bound to two preview accounts and confirm sign-in with a code; a binding made in
// 安全设置 adds a row, so the same identity later signs in to that account.
const seededIdentities=[
  {provider:'GOOGLE',subject:String(existing.userId),user:existing,requiresCode:true},
  {provider:'TELEGRAM',subject:String(demoReferralBuyer.user.userId),user:demoReferralBuyer.user,requiresCode:true},
];

export function createAuthDemo(state) {
  const flows=new Map(),challenges=new Map(),tickets=new Set(),otps=new Map(),attempts=new Map();
  let savedAttemptSeeded=false;
  const trace=[];
  const ok=data=>({status:200,body:{code:0,message:'OK',data}});
  const fail=(status,message,data=null)=>({status,body:{code:status,message,data}});
  const identities=()=>state.oauthDemoProviderIdentities??=structuredClone(seededIdentities);
  const linksFor=accountId=>identities().filter(row=>String(row.user.userId)===accountId).map(row=>row.provider);
  const activeUser=()=>state.authUser??(state.promotionBuyer==='sponsored-new'?demoReferralBuyer.user:existing);
  function registrationReceipt() {
    return state.referralRewardConfigState === 'disabled'
      ? { ...availableGiftReceipt, giftStatus: 'UNAVAILABLE', giftUsdt: null, giftNex: null }
      : availableGiftReceipt;
  }
  function registrationAttribution(raw, refuseSuppliedCode = false) {
    const code = (raw ?? '').trim().replaceAll('-', '').toUpperCase();
    if (!code && ['on', 'stale'].includes(state.inviteCodeRequiredState)) {
      return { rejection: 'USER_REGISTRATION_SPONSOR_REQUIRED' };
    }
    if (code && refuseSuppliedCode) return { rejection: 'USER_REGISTRATION_SPONSOR_INVALID' };
    const sponsor = demoRegistrationSponsor(code);
    if (code && !sponsor) return { rejection: 'USER_REGISTRATION_SPONSOR_NOT_FOUND' };
    // A CS code binds an advisor and does not produce an inviter in the receipt.
    const receipt = registrationReceipt();
    return { receipt: sponsor?.kind === 'USER'
      ? { ...receipt, sponsorCode: code, sponsorDisplayName: sponsor.displayName }
      : receipt };
  }
  function session(user,registrationReceipt) {
    state.authState='signed-in';state.authUser=user;
    return ok({accessToken:issuePreviewAccessToken(state,user.userId),refreshToken:null,tokenType:'Bearer',user,...(registrationReceipt?{registrationReceipt}:{})});
  }
  function issueLogin(user, registrationReceipt, deviceName) {
    demoSecurityAccount(state, user.userId).deviceName = deviceName || 'UVEL H5';
    return session(user, registrationReceipt);
  }
  const signIn = createSignInDemo(state, (user, deviceName) => issueLogin(user, null, deviceName));
  return {
    trace,
    savedAttempt() {
      if(savedAttemptSeeded||state.savedAttemptState==='none')return null;
      savedAttemptSeeded=true;
      const attempt={loginAttemptId:randomBytes(16).toString('hex'),recoveryProof:randomBytes(32).toString('base64url'),
        installationId:state.savedAttemptState==='legacy-empty'?'':'preview-previous-browser-id',executionSupported:false,
        authMethod:'OTP',authReference:'LOGIN-'+randomBytes(16).toString('hex'),pending:true,context:{countryCode:'+86',phone:'13800000000'}};
      const registration=state.savedAttemptState==='registration';
      const user=registration?{...existing,userId:583920417,phone:'13800000001',onboardingComplete:false}:existing;
      if(registration)Object.assign(attempt,{authMethod:'REGISTRATION',authReference:user.countryCode+':'+user.phone,
        context:{countryCode:user.countryCode,phone:user.phone,language:'en',sponsorCode:null,challengeNo:'REG-'+randomBytes(16).toString('hex')}});
      attempts.set(attempt.loginAttemptId,{...attempt,response:{user,...(registration?{registrationReceipt:registrationReceipt()}:{})}});
      return attempt;
    },
    reset(){savedAttemptSeeded=false;attempts.clear();flows.clear();challenges.clear();tickets.clear();otps.clear();signIn.reset();delete state.authUser;clearPreviewAccessToken(state);delete state.captchaInvalidReturned;},
    // Only the paths modelled below; any other /auth/users/* request falls through to the App fixture instead of
    // being answered AUTH_PREVIEW_NOT_MODELLED.
    handles(path){return signIn.handles(path)||MODELLED_AUTH.test(path)||path.startsWith('/api/auth/captcha/')||['/api/app/security/phone/challenge','/api/app/security/phone','/api/app/security/two-factor/challenge','/api/app/security/two-factor'].includes(path);},
    handle(url,method,headers,body) {
      const path=url.pathname;
      if(method==='POST'&&path!=='/auth/users/refresh') {
        trace.push({path,installationId:headers['x-nexgrid-installation-id']??'',clientSurface:headers['x-nexgrid-client-surface']??'',executionSupported:headers['x-nexgrid-execution-supported']??'',refreshMode:headers['x-nexion-refresh-mode']??'',captchaTicketPresent:!!body.captchaTicket,sponsorCode:body.sponsorCode??null,attemptId:headers['x-nexgrid-login-attempt-id']??null});
      }
      if(signIn.handles(path))return signIn.handle(path,body);
      if(path==='/auth/users/refresh')
        return state.authState==='signed-in'&&(!headers.authorization||previewAccountId(state,headers))
          ? session(activeUser()) : fail(401,'USER_REFRESH_TOKEN_REQUIRED');
      if(['/auth/users/logout','/auth/users/session/discard'].includes(path)){
        if(headers.authorization&&!previewAccountId(state,headers))return fail(401,'AUTH_REQUIRED');
        state.authState='signed-out';delete state.authUser;clearPreviewAccessToken(state);return ok(null);
      }
      if(/^\/auth\/users\/login\/attempts\/[^/]+\/recover$/.test(path)) {
        const attempt=attempts.get(path.split('/').at(-2));
        if(!attempt)return fail(401,'LOGIN_ATTEMPT_RECOVERY_INVALID');
        const proofMatches=attempt.recoveryProof===body.recoveryProof&&attempt.recoveryProof===headers['x-nexgrid-login-recovery-key'];
        trace.at(-1).proofMatches=proofMatches;
        if(!proofMatches)return fail(401,'LOGIN_ATTEMPT_RECOVERY_INVALID');
        if(attempt.installationId!==body.installationId||attempt.installationId!==(headers['x-nexgrid-installation-id']??'')
          ||attempt.executionSupported!==body.executionSupported||String(attempt.executionSupported)!==headers['x-nexgrid-execution-supported']
          ||attempt.authMethod!==body.authMethod||attempt.authReference!==body.authReference)return fail(409,'LOGIN_ATTEMPT_CONTEXT_MISMATCH');
        if(attempt.waitForReplay&&!attempt.replayed)return fail(503,'PREVIEW_RECOVERY_UNAVAILABLE');
        if(attempt.rejection)return fail(401,'LOGIN_ATTEMPT_RECOVERY_INVALID');
        return issueLogin(attempt.response.user,attempt.response.registrationReceipt,attempt.deviceName);
      }
      if(path==='/api/app/security/two-factor/challenge') {
        const accountId=previewAccountId(state,headers);
        if(!accountId)return fail(401,'AUTH_REQUIRED');
        if(!(state.authUser??existing).phone)return fail(422,'USER_PHONE_REQUIRED');
        const challengeNo='SEC2FA-'+randomBytes(16).toString('hex');
        otps.set(challengeNo,{accountId,enabled:body.enabled});
        return ok({challengeNo,expiresInSeconds:300,phoneMasked:'***'+(state.authUser??existing).phone.slice(-4)});
      }
      if(path==='/api/app/security/two-factor') {
        const accountId=previewAccountId(state,headers);
        if(!accountId)return fail(401,'AUTH_REQUIRED');
        const otp=otps.get(body.challengeNo);
        if(otp?.accountId!==accountId||otp.enabled!==body.enabled||body.code!=='123456')return fail(422,'USER_TWO_FACTOR_CHALLENGE_INVALID');
        otps.delete(body.challengeNo);
        demoSecurityAccount(state,accountId).twoFactorEnabled=body.enabled;
        return ok({twoFactorEnabled:body.enabled});
      }
      if(path==='/api/app/security/phone/challenge') {
        if(state.authUser?.phone)return fail(409,'USER_PHONE_ALREADY_BOUND');
        if(state.phoneBindingState==='used')return fail(409,'USER_PHONE_ALREADY_USED');
        if(state.phoneBindingState==='captcha'&&!tickets.delete(body.captchaTicket))return fail(428,'USER_CAPTCHA_REQUIRED');
        const challengeNo='REG-'+randomBytes(16).toString('hex');otps.set(challengeNo,body.countryCode+body.phone);
        return ok({challengeNo,resendAfterSec:1,deliveryHint:'***'+body.phone.slice(-4)});
      }
      if(path==='/api/app/security/phone') {
        if(otps.get(body.challengeNo)!==body.countryCode+body.phone||body.code!=='123456')return fail(422,'USER_PHONE_BINDING_CODE_INVALID');
        otps.delete(body.challengeNo);state.authUser={...state.authUser,countryCode:body.countryCode,phone:body.phone};
        return ok({status:'PHONE_BOUND'});
      }
      if(path.endsWith('/oauth/provider/available'))return ok(['GOOGLE','APPLE','TELEGRAM']);
      if(path.endsWith('/oauth/provider/linked')) {
        const accountId=previewAccountId(state,headers);
        return accountId?ok(linksFor(accountId)):fail(401,'AUTH_REQUIRED');
      }
      if(path.endsWith('/oauth/provider/start')) {
        if(state.oauthState==='start-failed')return fail(503,'OAUTH_PROVIDER_UNAVAILABLE');
        const intent=body.intent==='LINK'?'LINK':'LOGIN',accountId=intent==='LINK'?previewAccountId(state,headers):null;
        if(intent==='LINK'&&!accountId)return fail(401,'AUTH_REQUIRED');
        if(intent==='LINK'&&linksFor(accountId).includes(body.provider))return fail(409,'OAUTH_PROVIDER_ALREADY_LINKED');
        // The existing-account scenario picks the latest binding. The signup scenario reuses one
        // simulated identity per provider so a second authorization can sign in to the new account.
        const bound=intent==='LOGIN'&&state.oauthState==='existing'?identities().findLast(row=>row.provider===body.provider):null;
        const subject=accountId??bound?.subject??(state.oauthState==='signup'?'signup':'new-'+randomBytes(8).toString('hex'));
        const displayName=accountId?activeUser().nickname:bound?.user.nickname??'Preview identity';
        const flowId='OIDC-'+randomBytes(16).toString('hex'),flowKey=randomBytes(32).toString('base64url'),receipt=randomBytes(32).toString('base64url'),browserState=randomBytes(32).toString('base64url');
        flows.set(flowId,{flowId,flowKey,receipt,browserState,provider:body.provider,intent,accountId,subject,displayName,sponsorCode:body.sponsorCode,approved:false});
        return ok({flowId,flowKey,expiresInSec:600,authorizationUrl:url.origin+'/auth/users/oauth/provider/authorize/'+browserState});
      }
      if(path.includes('/oauth/provider/authorize/')) {
        const flow=[...flows.values()].find(f=>f.browserState===path.split('/').at(-1));
        if(!flow)return fail(404,'OAUTH_FLOW_INVALID');
        return {status:200,html:`<!doctype html><meta charset="utf-8"><title>Mock ${flow.provider}</title><h1>Mock ${flow.provider}</h1><p>Local preview authorization only.</p><button id="approve">Approve</button><script>document.getElementById('approve').onclick=async()=>{await fetch('/auth/users/oauth/provider/preview-approve',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({flowId:${JSON.stringify(flow.flowId)}})});window.opener.postMessage(${JSON.stringify({type:'uvel-oauth',flowId:flow.flowId,receipt:flow.receipt})},${JSON.stringify(url.origin)});};</script>`};
      }
      if(path.endsWith('/oauth/provider/preview-approve')) {const flow=flows.get(body.flowId);if(!flow)return fail(404,'OAUTH_FLOW_INVALID');flow.approved=true;return ok(null);}
      if(path.endsWith('/oauth/provider/link')) {
        // Account linking is its own intent: it never signs in. It binds the authorized identity to the signed-in
        // account after the current password (preview Local404Pass!) matches.
        const flow=flows.get(body.flowId),accountId=previewAccountId(state,headers);
        if(!flow||flow.intent!=='LINK'||flow.flowKey!==body.flowKey||!flow.approved||body.receipt!==flow.receipt)return fail(422,'OAUTH_FLOW_INVALID');
        if(!accountId||accountId!==flow.accountId)return fail(403,'AUTH_REQUIRED');
        if(typeof body.password!=='string'||!demoAccountPasswordMatches(state,body.password,accountId))return fail(403,'OAUTH_LINK_PASSWORD_INVALID');
        if(linksFor(accountId).includes(flow.provider))return fail(409,'OAUTH_PROVIDER_ALREADY_LINKED');
        flows.delete(flow.flowId);identities().push({provider:flow.provider,subject:flow.subject,user:activeUser()});
        return ok(null);
      }
      if(path.endsWith('/oauth/provider/status')||path.endsWith('/oauth/provider/complete')) {
        const flow=flows.get(body.flowId);
        if(!flow||flow.flowKey!==body.flowKey||(path.endsWith('/complete')&&flow.intent==='LINK'))return fail(422,'OAUTH_FLOW_INVALID');
        const verified=flow.approved&&body.receipt===flow.receipt;
        if(path.endsWith('/status'))return ok({status:verified?'VERIFIED':'PENDING',provider:flow.provider,displayName:verified?flow.displayName:null});
        if(flow.expired) {
          const attempt=attempts.get(headers['x-nexgrid-login-attempt-id']);if(attempt)attempt.replayed=true;
          return fail(401,'OAUTH_FLOW_EXPIRED');
        }
        if(!verified)return fail(422,'OAUTH_RECEIPT_INVALID');
        if(!/^[A-Za-z0-9._:-]{1,128}$/.test(headers['x-nexgrid-installation-id']??'')||headers['x-nexgrid-execution-supported']!=='false'||headers['x-nexion-refresh-mode']!=='cookie')return fail(422,'LOGIN_INSTALLATION_INVALID');
        // A bound identity signs in to its account. The seeded bindings, and an account with two-step verification
        // on, confirm with a code first. A replay of the signup flow still uses its original attempt and receipt.
        const identity=identities().find(row=>row.provider===flow.provider&&row.subject===flow.subject);
        if(identity&&!flow.signupAttemptId) {
          const {user}=identity;
          if(identity.requiresCode||demoSecurityAccount(state,user.userId).twoFactorEnabled) {
            if(!body.challengeNo&&!body.code) {
              const deliveryHint='****'+user.phone.slice(-4);
              flow.challengeNo??='OTP-'+randomBytes(16).toString('hex');
              return fail(428,'USER_TWO_FACTOR_VERIFICATION_REQUIRED',{accessToken:null,refreshToken:null,tokenType:'Challenge',
                user:{...user,phone:deliveryHint},challengeNo:flow.challengeNo,deliveryHint});
            }
            if(body.challengeNo!==flow.challengeNo||body.code!=='123456')return fail(422,'USER_TWO_FACTOR_CHALLENGE_INVALID');
          }
          flows.delete(flow.flowId);
          return issueLogin(user,null,body.deviceName);
        }
        if(['lost-unissued','lost-issued'].includes(state.oauthState)) {
          // Accelerated server expiry avoids a ten-minute preview wait. An issued
          // session remains recoverable with its original fingerprint and proof.
          flow.expired=true;
          if(state.oauthState==='lost-issued')attempts.set(headers['x-nexgrid-login-attempt-id'],{
            recoveryProof:headers['x-nexgrid-login-recovery-key'],installationId:headers['x-nexgrid-installation-id'],
            executionSupported:false,authMethod:'OAUTH',authReference:flow.provider+':'+flow.flowId,waitForReplay:true,deviceName:body.deviceName,
            response:{user:existing}});
          // A gateway failure is deterministic here; a destroyed socket may be
          // transparently retried by Chromium before the UI observes the loss.
          return fail(504,'PREVIEW_COMPLETE_RESPONSE_LOST');
        }
        const attemptId=headers['x-nexgrid-login-attempt-id'], recoveryProof=headers['x-nexgrid-login-recovery-key'];
        if(!/^[A-Za-z0-9_-]{16,80}$/.test(attemptId??'')||!/^[A-Za-z0-9_-]{43,128}$/.test(recoveryProof??''))return fail(422,'LOGIN_ATTEMPT_INVALID');
        const installationId=headers['x-nexgrid-installation-id'], authReference=flow.provider+':'+flow.flowId;
        if(flow.signupAttemptId&&flow.signupAttemptId!==attemptId)return fail(409,'LOGIN_ATTEMPT_CONTEXT_MISMATCH');
        const retained=attempts.get(attemptId);
        if(retained) {
          if(retained.recoveryProof!==recoveryProof)return fail(401,'LOGIN_ATTEMPT_RECOVERY_INVALID');
          if(retained.installationId!==installationId||retained.authMethod!=='OAUTH'||retained.authReference!==authReference)
            return fail(409,'LOGIN_ATTEMPT_CONTEXT_MISMATCH');
          if(retained.rejection)return fail(422,retained.rejection);
          return issueLogin(retained.response.user,retained.response.registrationReceipt,retained.deviceName);
        }
        if(state.oauthState==='device-limit')return fail(409,'USER_REGISTRATION_DEVICE_LIMIT');
        if(state.oauthState==='ip-limit')return fail(409,'USER_REGISTRATION_K1_IP_LIMIT');
        const { rejection, receipt } = registrationAttribution(flow.sponsorCode, state.oauthState === 'invite-refused');
        if (rejection === 'USER_REGISTRATION_SPONSOR_REQUIRED' && state.oauthState === 'invite-required-retry') {
          // Hide the refusal from the first completion. No session can be recovered, and
          // replaying this authorization with its original attempt proof reveals the refusal.
          flow.signupAttemptId = attemptId;
          attempts.set(attemptId, { recoveryProof, installationId, executionSupported: false, authMethod: 'OAUTH', authReference, rejection });
          return fail(503, 'PREVIEW_COMPLETION_RESPONSE_UNAVAILABLE');
        }
        if (rejection) return fail(422, rejection);
        const user={...existing,userId:900003,countryCode:'',phone:'',nickname:'Preview identity',onboardingComplete:false};
        const response=issueLogin(user,receipt,body.deviceName);
        identities().push({provider:flow.provider,subject:flow.subject,user});
        flow.signupAttemptId=attemptId;
        attempts.set(attemptId,{recoveryProof,installationId,executionSupported:false,authMethod:'OAUTH',authReference,deviceName:body.deviceName,response:response.body.data});
        return response;
      }
      if(path==='/api/auth/captcha/challenge') {
        const challengeId='PREVIEW-'+randomBytes(16).toString('hex');challenges.set(challengeId,body.scene);
        return ok({challengeId,backgroundImage:background,pieceImage:piece,width:300,height:150,pieceWidth:40,pieceHeight:40,pieceY:55,expiresInSec:120});
      }
      if(path==='/api/auth/captcha/verify') {
        if(challenges.get(body.challengeId)!==body.scene||Math.abs(body.offsetX-150)>8)return fail(422,'USER_CAPTCHA_INVALID');
        challenges.delete(body.challengeId);const ticket='PREVIEW-'+randomBytes(24).toString('hex');tickets.add(ticket);
        return ok({ticket,expiresInSec:120});
      }
      const otpSend=path.match(/^\/auth\/users\/(register|password-reset)\/otp\/send$/);
      if(otpSend) {
        if(otpSend[1]==='register') {
          if(!body.captchaTicket)return fail(428,'USER_CAPTCHA_REQUIRED');
          if(!tickets.delete(body.captchaTicket))return fail(422,'USER_CAPTCHA_TICKET_INVALID');
          if(state.registrationState==='captcha-invalid'&&!state.captchaInvalidReturned){state.captchaInvalidReturned=true;return fail(422,'USER_CAPTCHA_TICKET_INVALID');}
        }
        const prefix=otpSend[1]==='register'?'REG':'RESET';
        const challengeNo=prefix+'-'+randomBytes(16).toString('hex');
        // As AppUserPasswordResetService: an unknown number still gets a challenge number but no usable challenge,
        // and a new reset code replaces the account's open one.
        const resetUser=prefix==='RESET'?findDemoSignInUser(body.countryCode,body.phone):null;
        if(resetUser)for(const [open,otp] of otps)if(otp.resetUserId===resetUser.userId)otps.delete(open);
        if(prefix==='REG'||resetUser)otps.set(challengeNo,{countryCode:body.countryCode,phone:body.phone,installationId:headers['x-nexgrid-installation-id']??'',resetUserId:resetUser?.userId});
        return ok({challengeNo,resendAfterSec:1,deliveryHint:'***'+body.phone.slice(-4)});
      }
      if(path==='/auth/users/register') {
        const attempt=attempts.get(headers['x-nexgrid-login-attempt-id']);
        if(attempt?.authMethod==='REGISTRATION') {
          if(attempt.recoveryProof!==headers['x-nexgrid-login-recovery-key'])return fail(401,'LOGIN_ATTEMPT_RECOVERY_INVALID');
          if(attempt.installationId!==(headers['x-nexgrid-installation-id']??'')||headers['x-nexgrid-execution-supported']!=='false'
            ||attempt.authReference!==body.countryCode+':'+body.phone)return fail(409,'LOGIN_ATTEMPT_CONTEXT_MISMATCH');
          return issueLogin(attempt.response.user,attempt.response.registrationReceipt,attempt.deviceName);
        }
      }
      if(path==='/auth/users/password-reset/otp/verify'||path==='/auth/users/password-reset/otp/complete') {
        // As AppUserPasswordResetService: a wrong code, a replaced or used challenge and a weak new password are all
        // USER_PASSWORD_RESET_CHALLENGE_INVALID; the challenge is spent only when the password actually changes.
        const user=findDemoSignInUser(body.countryCode,body.phone),otp=otps.get(body.challengeNo);
        if(!user||!otp||otp.resetUserId!==user.userId||body.code!=='123456')return fail(422,'USER_PASSWORD_RESET_CHALLENGE_INVALID');
        if(path.endsWith('/verify'))return ok({status:'PASSWORD_RESET_OTP_VERIFIED'});
        if(typeof body.newPassword!=='string'||!isResetPasswordOk(body.newPassword,{phone:user.phone}))return fail(422,'USER_PASSWORD_RESET_CHALLENGE_INVALID');
        if(demoAccountPasswordMatches(state,body.newPassword,user.userId))return fail(422,'USER_NEW_PASSWORD_MUST_DIFFER');
        otps.delete(body.challengeNo);
        changeDemoPassword(state,user.userId,body.newPassword);
        return ok({status:'PASSWORD_RESET',revokedSessionCount:0});
      }
      if(['/auth/users/register','/auth/users/register/otp/verify'].includes(path)) {
        const otp=otps.get(body.challengeNo);
        if(!otp||!body.challengeNo.startsWith('REG-')||otp.countryCode!==body.countryCode||otp.phone!==body.phone||body.code!=='123456')return fail(422,'USER_REGISTRATION_OTP_INVALID');
        if(findDemoSignInUser(body.countryCode,body.phone))return fail(409,'USER_REGISTRATION_ACCOUNT_EXISTS');
        if(path==='/auth/users/register') {
          const { rejection, receipt } = registrationAttribution(body.sponsorCode);
          if (rejection) return fail(422, rejection);
          otps.delete(body.challengeNo);
          if(otp.installationId!==(headers['x-nexgrid-installation-id']??''))return fail(428,'USER_CAPTCHA_REQUIRED');
          if(state.registrationState==='device-limit')return fail(409,'USER_REGISTRATION_DEVICE_LIMIT');
          if(state.registrationState==='ip-limit')return fail(409,'USER_REGISTRATION_K1_IP_LIMIT');
          return issueLogin({...existing,userId:583920417,countryCode:body.countryCode,phone:body.phone,onboardingComplete:false},receipt,body.deviceName);
        }
        return ok({status:'REGISTRATION_OTP_VERIFIED'});
      }
      return fail(404,'AUTH_PREVIEW_NOT_MODELLED');
    },
  };
}
