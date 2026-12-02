#!/usr/bin/env node
// FEAT-WD01c 提现页费率门控自检 — node 直跑:
//   node scripts/selfcheck-feegate.mjs
//
// 读取失败时，只有符合条件的政策快照或原单报价可以用于展示。
// 抵扣、实际到账和提交仍由当前政策、服务端报价与提交快照控制。
// 文本哨兵保留关键模板门和资金请求参数，实际页面行为由 TEST 验收覆盖。
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const page = readFileSync(path.join(root, "src", "pages", "me", "wallet-withdraw.vue"), "utf8");

let pass = 0;
let fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name}${detail ? " — " + detail : ""}`); }
}

// 剥注释:本文件注释里会提到这些串,不剥会让判据被自己的说明污染。
const code = page
  .replace(/<!--[\s\S]*?-->/g, "")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/^[ \t]*\/\/.*$/gm, "");

// ── ① 可用性判据:**整式逐字**匹配,不用前缀正则 ──────
// 🔴 漏网史(2026-07-31 第 3 轮复验,已被真实踩中):原判据只锚前缀,
//    在尾部追加 `|| true`(伪装成临时调试开关)即可让整式恒真、把资金门整个架空,
//    而本哨兵与其余四道门**全绿放行**,坏配置下全页 6 处 NaN、失败态再不出现。
//    这与 selfcheck-fastlane 已修掉的「追加析取项」是同一个弱点,在兄弟哨兵里原样复发。
const norm = (s) => s.replace(/\s+/g, " ").trim();
const flat = norm(code);
// 只有真实政策可用。原单重试沿用原报价，当前网络关闭不能阻断重试。
const FEE_USABLE_DEF = "const feeConfigUsable = computed(() => { const policy = withdrawalPolicy.value; return policy !== null && (!!pendingAttempt.value || policy.enabledNetworks.includes(network.value)) && policy.nexFeeOffsetRate > 0; });";
check("费率可用性含真实政策、开放网络或原单重试、合法抵扣率",
  flat.includes(FEE_USABLE_DEF));
check("不可用时提交被拦(submitDisabledReason 里有这道门)",
  /if \(!feeConfigUsable\.value\) return/.test(code));

// ── ② 所有吃费用数据的区块都挂同一个门 ────────────────
// 🔴 漏网史:原判据只查「门的字面量在文件里存在」,把它搬到一个无害空元素上、
//    再把真面板改回只按金额门控,哨兵照样全绿(重构残留的常见形态)。
//    改法:锚定**这个门和 NEX 面板的容器写在同一个标签上**。
check("🔴 NEX 抵扣面板本体挂了 feeConfigUsable 门(坏配置不渲染 NaN)",
  // 结构锚定 + **允许附加条件**:pin 整串会在正当地多挂一道门时假红(2026-08-01 加
  // quoteBlocked「提交不了就不给报价」时踩到),但仍必须与面板容器写在同一标签上。
  // 2026-11-01 P-45 改版:面板并入明细井,容器锚点由 :style="nexGateStyle" 换成 class="wd-fee__offset"。
  (() => {
    const m = code.match(/<view v-if="([^"]*)"[^>]*class="wd-fee__offset">/);
    return !!m && m[1].includes("feeConfigUsable") && m[1].includes("amountNum > 0");
  })(),
  "该面板只按金额门控 = 坏配置漏 NaN + 失败态显示与提示矛盾的费用数字");
check("网络已关闭时不展示新单费用，原单重试保留原报价",
  /<view v-if="!\(shownNetworkClosed && !pendingAttempt && NETWORKS\.length === 0\)" class="wd-fee mx-4">\s*<view v-if="shownNetworkClosed && !pendingAttempt" class="wd-fee__msg">/.test(code));
// 警告框那句「上方手续费可抵扣」也吃费用语境(同一类的第三例)
// 抵扣半句必须**两个条件都挂**:费率可用 + 已输入金额。
// 漏网史:第 4 轮只挂了前者 —— 未输入金额时明细区是「输入金额后显示费用明细」,
// 上方并无任何手续费,这句就成了悬空指代;而那正是打开提现页的落地首屏。
check("🔴 警告框的抵扣提示同时挂「费率可用」与「已输入金额」两个门",
  (() => {
    // 同上:锚定到抵扣说明**自己**所在容器的 v-if,允许其上再叠别的门。
    // 2026-11-01 P-45 改版:警告框撤掉,抵扣说明只剩开关下的 offsetHintText(全页唯一一处);
    // 旧半句 minWithdrawNoteOffset 若再出现,同样必须两门齐挂。
    const m = code.match(/<view v-if="([^"]*)" class="wd-fee__offset">[\s\S]*?\{\{ offsetHintText \}\}/);
    const legacy = [...code.matchAll(/<text v-if="([^"]*)"[^>]*>\{\{ t\.wallet\.minWithdrawNoteOffset \}\}<\/text>/g)];
    const gated = (cond) => cond.includes("feeConfigUsable") && cond.includes("amountNum > 0");
    return !!m && gated(m[1]) && code.split("{{ offsetHintText }}").length === 2
      && code.split("t.wallet.minWithdrawNoteOffset").length === legacy.length + 1
      && legacy.every((x) => gated(x[1]));
  })(),
  "少任一个都会变成悬空指代(失败态 / 未输入金额态)");
// 🔴 分隔符必须放在**各语言串自身**,模板里不得硬编码空格。
// 漏网史:第 5 轮我在模板里硬编码了一个西文空格修 `$20.The` 粘连,
// 结果中文渲染成「$20。 上方手续费…」—— 中文句号自带字宽间距,再补空格是排版错误。
// 这是「改一个语言、漏另一个」的同类第 6 例。分隔符归串自身:en/vi 带前导空格,zh 不带。
check("模板不硬编码分隔空格(分隔符归各语言串,CJK 才不会多空格)",
  !/\{\{ ' ' \}\}\{\{ t\.wallet\.minWithdrawNoteOffset \}\}/.test(code));
// 2026-10-29 文案审查:最低额只在金额区显示一次(minAmountLine),警告框不再重复。
const minimumPolicyDisplay = (source) => norm(source).includes("const minWithdrawable = computed(() => withdrawalPolicy.value?.minAmount ?? 0);")
  && norm(source).includes("const minAmountLine = computed(() => fmt(t.value.wallet.minAmountDynamic, { n: formatTruncatedAmount(withdrawalPolicySnapshot.value?.minAmount ?? 0), }));")
  && /<text v-if="balanceDisplayable">\{\{ minAmountLine \}\}<\/text><text v-else>—<\/text>/.test(source);
check("🔴 最低提现额从当前有效政策配置插值并格式化,不写死", minimumPolicyDisplay(code));
// ── ②b z1 B2(2026-08-10):质押劝阻卡禁在空表单渲染 ──────
// 漏网史:minWithdrawable 回退 0 时 `amountNum >= minWithdrawable` 对空表单(0)恒真,
// 劝阻卡在用户一个字没输时就弹出(真回归,z1 修掉)。三门齐挂:已输入金额 /
// 达到最低额 / 报价未被拦(这笔提交不了就不劝改质押)。整串钉在组件标签上防挪门。
check("质押劝阻卡只在金额达标且报价可用时展示",
  code.includes('<StakeAlternativeCard v-if="amountNum > 0 && amountNum >= minWithdrawable && !quoteBlocked && !remoteEligibilityFailed"'));

// 金额未填也展示已开放网络的手续费。首读走骨架，失败走报价或已读快照，缺数据写「—」。
const feeRow = code.match(/<view v-else class="wd-fee__r">([\s\S]*?)\{\{ networkConfirmationFeeText \}\}/)?.[1] ?? "";
check("开放网络的费用行不等待输入金额",
  feeRow.length > 0 && !/amountNum/.test(feeRow));
check("首读显示骨架，已读取、失败或原单重试走费用文本",
  /<view v-if="!withdrawalPolicySnapshot && !withdrawalPolicyError && !pendingAttempt" :style="feeSkeletonValueStyle"[^>]*\/>\s*<text v-else class="wd-fee__v">\s*$/.test(feeRow));
const confirmationFeeText = flat.match(/const networkConfirmationFeeText = computed\(\(\) => \{(.*?) \}\);/)?.[1] ?? "";
check("原单和服务端报价优先，未报价时仅用启用网络的政策费用",
  confirmationFeeText === ' const policy = withdrawalPolicy.value ?? withdrawalPolicySnapshot.value; const configuredFee = !pendingAttempt.value && policy?.enabledNetworks.includes(network.value) ? policy.networkConfirmFeeUsd[NETWORK_FEE_KEY[network.value]] : undefined; const fee = activeQuote.value?.networkFee ?? configuredFee; return fee == null ? "—" : formatNetworkConfirmationFee(fee);');
check("金额页与确认框共用零费无减号、正费用减号的格式",
  flat.includes('return (Number(fee) === 0 ? "0" : "−" + formatTruncatedAmount(fee)) + "\\u00A0USDT";')
  && confirmationFeeText.includes("formatNetworkConfirmationFee(fee)")
  && flat.includes("{ label: t.value.walletV3.feeConfirmRow, value: formatNetworkConfirmationFee(confirmedQuote.networkFee) }"));
check("失败态不放手动重试,由同一恢复入口每 30 秒持续重读",
  !/retryFeeConfig/.test(code)
  && /failed: \(\) => remoteApiEnabled && !!withdrawalPolicyError\.value && !withdrawalPolicyLoading\.value,\s*retry: loadWithdrawalPolicy,\s*repeatMs: 30_000/.test(code));
check("重试真能重拉配置(不是只清本地标志)",
  // z1(2026-08-10):重试改走 loadWithdrawalPolicy(仍是真重拉,只是换了通道)。
  /await loadWithdrawalPolicy\(\)/.test(code));

// ── ④ FEAT-WD02:惩罚费概念清零 + 抵扣意图链 ──────────
// 新模型 = 固定网络确认费 + 自选 NEX 抵扣。守三条:
//  a) 页面不得残留惩罚费语汇(penaltyFeeRate / feePenaltyRow / penaltyPctText);
//  b) 费用引擎必须吃 offsetWithNex 开关(删了它 = 回到强制自动烧);
//  c) 提交链必须把开关快照传进 submitWithdrawal(server 侧意图字段,PROD POST body 必填)。
check("🔴 页面无惩罚费残留(penaltyFeeRate/feePenaltyRow/penaltyPctText,注释已剥)",
  !/penaltyFeeRate|feePenaltyRow|penaltyPctText/.test(code));
check("服务端报价读取接收当前抵扣意图，确认前重取报价接收冻结后的意图",
  /requestWithdrawalEligibility\(account, network\.value, boundAddress\.value,\s*maxWithdrawable\.value, dailyFacts\.value, amountNum\.value, policyVersion, offsetWithNex\.value\)/.test(code)
  && /requestWithdrawalEligibility\([\s\S]{0,230}?snap\.offset[\s\S]{0,55}?\)/.test(code));
// 2026-08-04:开关快照并入统一提交快照 snap(三条 P1 同族收口,见 selfcheck-withdraw-freeze)。
// 2026-08-11 幂等 P0:抵扣意图多了一个来源 —— 未收口的上一次尝试(重放要发的是那一笔的
// 开关状态,不是当前开关)。判据只放行这一个前缀,换任何别的来源照红。
check("🔴 提交链传开关快照(offset 入 snap 且 snap.offset 进 submitWithdrawal —— server 意图字段)",
  /const snap = \{[\s\S]{0,600}?offset: (pending\?\.offset \?\? )?offsetWithNex\.value,/.test(code) &&
  /app\.submitWithdrawal\([\s\S]{0,400}?snap\.offset,/.test(code));
check("抵扣开关受会话、原单、确认中和提交中状态约束",
  /function toggleOffset\(\)[\s\S]{0,200}?if \(inputsLocked\.value\) return;/.test(code)
  && flat.includes("const inputsLocked = computed(() => !remoteSessionReady.value || !!pendingAttempt.value || submitting.value || confirmingSubmit.value);"));
check("费用行按当前绑定网络取键(networkConfirmFeeUsd[NETWORK_FEE_KEY[network]])",
  /networkConfirmFeeUsd\[NETWORK_FEE_KEY\[network\.value\]\]/.test(code));
check("费用说明是费用行旁的提示气泡(NxHintBubble 接两段说明,03 §3.5.1)",
  /<NxHintBubble :text="\[t\.walletV3\.feeWhyNetworkBody, t\.walletV3\.feeWhyOffsetBody\]" \/>/.test(code));

console.log(`\n${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
