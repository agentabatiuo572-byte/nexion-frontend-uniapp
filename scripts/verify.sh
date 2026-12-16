#!/usr/bin/env bash
# NexGrid uni-app 静态哨兵:只读源码,不起 server,不跑测试。
#
# Usage: bash scripts/verify.sh
#
# npm run verify(scripts/verify-chain.mjs)把它当一步跑;类型检查和生产构建由 verify-chain 负责。

set -u
# Every run owns its logs, including parallel runs from other worktrees.
VERIFY_LOG_PREFIX="${TMPDIR:-/tmp}/nexgrid-verify-$$"
PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PROJECT_DIR"

# 🔴 判定 locale 钉死(2026-08-15 A/B 实锤,2/2 复现):login shell 的 profile 会带进
#   LANG=zh_CN.UTF-8,同一个 GNU sed 4.9 在多字节模式下对含 emoji 的注释行做
#   `s|…//.*$|…|` 剥除会**静默失败** —— platform-anchor 禁令因此把 platform-stats.ts
#   族B 说明注释误判成代码面(447/1 假红);反向更险:剥注释失败会让「消费计数 ≥2」
#   类门被注释行虚增计数(死代码假绿)。LANG unset(C locale)则剥除干净。
#   门的判定不许随启动者 shell 环境漂移;全部文本门按字节语义跑
#   (脚本内 UTF-8 模式串按字节比对,中文/emoji 字面匹配不受影响)。
export LC_ALL=C

G='\033[0;32m'; R='\033[0;31m'; Y='\033[1;33m'; C='\033[0;36m'; N='\033[0m'
pass=0; fail=0; known=0

NODE_BIN="${NODE_BIN:-node}"
if ! command -v "$NODE_BIN" >/dev/null 2>&1 && command -v node.exe >/dev/null 2>&1; then
  NODE_BIN="node.exe"
fi

# admin 仓根解析:优先当前正式目录 `../nexion-frontend-pc`,兼容旧检出位置。
# 候选按序:`../nexion-frontend-pc` → `../admin-ops` → `../nexion-ops-console`
# → `.claude/worktrees/nexion-ops-console`(pkg.mjs close 在合并树里建的 junction);linked worktree
# (.claude/worktrees/*)下相对路径落空 → 用 git common-dir 反推主仓根再按同一顺序找。
# 候选必须真含 admin 仓标志文件(scripts/platform-config-contract-parity.mjs)才算命中,空目录 / 悬空 junction 不算。
# 全部落空时 ADMIN_ROOT 保持原相对值 → 下游各消费点维持原 bad/skip 行为(判据失效必红,不静默跳过)。
ADMIN_ROOT="$PROJECT_DIR/../nexion-frontend-pc"
resolve_admin_root() {
  local main_git_dir base cand
  main_git_dir=$(git -C "$PROJECT_DIR" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)
  for base in "$PROJECT_DIR" "${main_git_dir:+$(dirname "$main_git_dir")}"; do
    [ -n "$base" ] || continue
    for cand in "$base/../nexion-frontend-pc" "$base/../admin-ops" "$base/../nexion-ops-console" "$base/.claude/worktrees/nexion-ops-console"; do
      if [ -f "$cand/scripts/platform-config-contract-parity.mjs" ]; then printf '%s\n' "$cand"; return 0; fi
    done
  done
  return 1
}
if admin_root_resolved=$(resolve_admin_root); then ADMIN_ROOT="$admin_root_resolved"; fi

# ── 已知红(Tier 1-C):scripts/known-red.json 里登记的格(FAIL 标题固定前缀)未到期记 KNOWN-RED 不进 fail;到期回红。
#    清单由 scripts/lib/known-red.mjs 校验(静态段有「已知红清单门」);这里只读它吐出的 TSV(prefix / until / why / active|expired)。
KNOWN_RED_TSV="${VERIFY_LOG_PREFIX}-uniapp-known-red.$$.tsv"
"${NODE_BIN:-node}" scripts/lib/known-red.mjs cells > "$KNOWN_RED_TSV" 2>/dev/null || : > "$KNOWN_RED_TSV"
known_red_match() {   # $1=FAIL 标题 → 命中则打印 "until<TAB>why<TAB>status" 并返回 0
  local title="$1" prefix until why status
  [ -s "$KNOWN_RED_TSV" ] || return 1
  while IFS=$'\t' read -r prefix until why status; do
    [ -n "$prefix" ] || continue
    case "$title" in "$prefix"*) printf '%s\t%s\t%s\n' "$until" "$why" "$status"; return 0;; esac
  done < "$KNOWN_RED_TSV"
  return 1
}
# ⚠ 标记放格式串不放 %s 参数位:POSIX printf 只在格式串里解释 \033 色码(P2-1);消息位禁 %(无用户输入)
ok()   { printf "  ${G}PASS${N}  %s\n" "$1"; pass=$((pass+1)); }
bad()  {
  local kr until why status
  if kr=$(known_red_match "$1"); then
    IFS=$'\t' read -r until why status <<< "$kr"
    if [ "$status" = "active" ]; then printf "  ${Y}KNOWN-RED${N}  %s ${Y}(已知红,到期 %s:%s)${N}\n" "$1" "$until" "$why"; known=$((known+1)); return 0; fi
    printf "  ${R}FAIL${N}  %s ${R}(已知红已到期 %s,须处理:%s)${N}\n" "$1" "$until" "$why"; fail=$((fail+1)); return 0
  fi
  printf "  ${R}FAIL${N}  %s\n" "$1"; fail=$((fail+1))
}



# grep sentinel: FAIL if pattern is found in src (excluding allowed paths)
sentinel_absent() {
  local label="$1" pattern="$2"
  local hits
  hits=$(grep -rEnI "$pattern" src 2>/dev/null | grep -vE '(\.d\.ts|/i18n/messages/|/styles/tokens\.css)' | head -5)
  if [ -z "$hits" ]; then ok "$label (0 hits)"; else bad "$label"; echo "$hits" | sed 's/^/        /'; fi
}

# grep sentinel: FAIL if pattern is ABSENT from a specific file (presence assertion)
sentinel_present() {
  local label="$1" file="$2" pattern="$3"
  if grep -qE "$pattern" "$file" 2>/dev/null; then ok "$label"; else bad "$label (missing /$pattern/ in $file)"; fi
}

echo -e "${C}━━ NexGrid uni-app 静态哨兵 ━━${N}"
if "$NODE_BIN" scripts/lib/known-red.mjs lint > "${VERIFY_LOG_PREFIX}-uni-known-red-lint.log" 2>&1; then
  ok "已知红清单门 — $(tail -1 "${VERIFY_LOG_PREFIX}-uni-known-red-lint.log")"
else
  bad "已知红清单门失败 — node scripts/lib/known-red.mjs lint 看明细"; sed 's/^/        /' "${VERIFY_LOG_PREFIX}-uni-known-red-lint.log" | head -12
fi

# ── (1) type-check ──
echo -e "${C}[0] 静态门(不依赖 dev server,必须排在任何 preflight 之前)${N}"
# 🔴 前移理由(2026-08-12 独立审计 P1-3):这两道门原本排在 2800+ 行,而 [2.5] preflight
# 曾因一个 unbound variable 在 245 行崩死 —— 于是「能抓这件事的门恰恰跑不到」。
# 判据:不依赖 dev server 的纯静态门,一律排在任何可能中止的 preflight 之前。
conflict_marker_gate() {
  if "$NODE_BIN" scripts/conflict-marker-gate.mjs > "${VERIFY_LOG_PREFIX}-uniapp-conflict-marker.log" 2>&1; then
    ok "冲突标记哨兵 — $(tail -1 "${VERIFY_LOG_PREFIX}-uniapp-conflict-marker.log")"
  else
    bad "残留冲突标记 — node scripts/conflict-marker-gate.mjs 看明细"
    grep -E "^(FAIL|        )" "${VERIFY_LOG_PREFIX}-uniapp-conflict-marker.log" | head -10 | sed "s/^/        /"
  fi
}
conflict_marker_gate
# 交接书指针门:docs/HANDOFF 只许一行式索引,正文住后台仓(2026-08-14,曾漂 12 条正文 + U-4 撞号重编 U-19)。
# 后台仓缺席的环境(临时 worktree / 独立 checkout)里跨仓半边显式 SKIP,本地判据照跑 —— PASS 行会写明跑了哪半。
handoff_pointer_gate() {
  if "$NODE_BIN" scripts/handoff-pointer-gate.mjs > "${VERIFY_LOG_PREFIX}-uniapp-handoff-pointer.log" 2>&1; then
    ok "交接书指针门 — $(tail -1 "${VERIFY_LOG_PREFIX}-uniapp-handoff-pointer.log")"
  else
    bad "交接书指针漂移 — node scripts/handoff-pointer-gate.mjs 看明细"
    grep -E "^(FAIL|  - )" "${VERIFY_LOG_PREFIX}-uniapp-handoff-pointer.log" | head -10 | sed "s/^/        /"
  fi
}
handoff_pointer_gate
runtime_flag_parity_gate() {
  if "$NODE_BIN" scripts/runtime-flag-parity-gate.mjs > "${VERIFY_LOG_PREFIX}-uniapp-flag-parity.log" 2>&1; then
    ok "运行时开关等价门 — $(tail -1 "${VERIFY_LOG_PREFIX}-uniapp-flag-parity.log")"
  else
    bad "运行时开关等价门失败 — node scripts/runtime-flag-parity-gate.mjs 看明细"
    grep -E "^(FAIL|  )" "${VERIFY_LOG_PREFIX}-uniapp-flag-parity.log" | head -8 | sed "s/^/        /"
  fi
}
runtime_flag_parity_gate
api_idempotency_key_gate() {
  if "$NODE_BIN" scripts/api-idempotency-key-gate.mjs > "${VERIFY_LOG_PREFIX}-uniapp-idem-key.log" 2>&1; then
    ok "接口幂等键稳定性门 — $(tail -1 "${VERIFY_LOG_PREFIX}-uniapp-idem-key.log")"
  else
    bad "接口幂等键不稳定 — node scripts/api-idempotency-key-gate.mjs 看明细"
    grep -E "^(FAIL|  FAIL|        )" "${VERIFY_LOG_PREFIX}-uniapp-idem-key.log" | head -10 | sed "s/^/        /"
  fi
}
api_idempotency_key_gate
# vite 监视器锚定门(P-100):拉黑 .claude 的 ignore 必须锚在本树绝对路径。写成通配
# `**/.claude/**` 会把 worktree(住在 <主 checkout>/.claude/worktrees/<name>/)的全部源码
# 一起拉黑 —— dev server 静默不跟进改动,改完 curl 回来还是旧转译产物,红测因此假绿。
vite_watch_anchor_gate() {
  if "$NODE_BIN" scripts/vite-watch-anchor-gate.mjs > "${VERIFY_LOG_PREFIX}-uniapp-vite-watch-anchor.log" 2>&1; then
    ok "vite 监视器锚定门 — $(grep -E '^PASS' "${VERIFY_LOG_PREFIX}-uniapp-vite-watch-anchor.log" | tail -1)"
  else
    bad "vite 监视器 ignore 没锚在本树 — node scripts/vite-watch-anchor-gate.mjs 看明细"
    grep -E "^FAIL" "${VERIFY_LOG_PREFIX}-uniapp-vite-watch-anchor.log" | head -5 | sed "s/^/        /"
  fi
}
vite_watch_anchor_gate

# 🔴 紧跟类型检查:同一类(编译器能精确判定的)问题归在一处。守的是「store 里不许有
# 不可达代码」—— 2026-08-13 创世五个动作的本地实现全成死代码,而它长得完全正常,
# 还把 selfcheck-genesis-gate 的文本判据哄绿了(判据句就躺在死代码里)。
store_unreachable_gate() {
  if "$NODE_BIN" scripts/store-unreachable-code-gate.mjs > "${VERIFY_LOG_PREFIX}-uniapp-store-unreachable.log" 2>&1; then
    ok "store 不可达代码门 — $(tail -1 "${VERIFY_LOG_PREFIX}-uniapp-store-unreachable.log")"
  else
    bad "store 里出现不可达代码 — node scripts/store-unreachable-code-gate.mjs 看明细"
    grep -E "^(FAIL|  FAIL)" "${VERIFY_LOG_PREFIX}-uniapp-store-unreachable.log" | head -6 | sed "s/^/        /"
  fi
}
store_unreachable_gate

# ── renderjs 根元素门(2026-11-18):声明 renderjs 的 .vue 根必须是单个原生元素(Fragment / 组件根会让 App 视图层丢操作或覆盖 owner)──
renderjs_root_gate() {
  if "$NODE_BIN" scripts/renderjs-root-gate.mjs > "${VERIFY_LOG_PREFIX}-uniapp-renderjs-root.log" 2>&1; then
    ok "$(tail -1 "${VERIFY_LOG_PREFIX}-uniapp-renderjs-root.log")"
  else
    bad "renderjs 声明在非单原生根的组件或页面上 — 移到以原生元素为根的子组件"
    tail -8 "${VERIFY_LOG_PREFIX}-uniapp-renderjs-root.log" | sed 's/^/        /'
  fi
}
renderjs_root_gate

echo -e "${C}[1.5] i18n mirror${N}"
if "$NODE_BIN" scripts/i18n-key-mirror.mjs >"${VERIFY_LOG_PREFIX}-uni-i18n-mirror.log" 2>&1; then
  ok "$(cat "${VERIFY_LOG_PREFIX}-uni-i18n-mirror.log")"
else
  bad "i18n en/zh key mismatch"; head -20 "${VERIFY_LOG_PREFIX}-uni-i18n-mirror.log" | sed 's/^/        /'
fi

# ── 硬编码中文哨兵(2026-08-11)──────────────────────────────────────────────
# 上面的镜像门只保证「已进词典的 key 三语齐」,对**压根没进词典**的字符串无感:
# c37e642 一个提交把 10 个文件的用户可见文案直接写成中文,本文件里所有文案哨兵
# (mock/演示词表 · funnel-meta · TRIAL02 · markdown 残留)全部没响 —— 它们只扫
# src/i18n/messages/*.ts 的值,且判据是**枚举词表**,新词天然不在表里。
# 本门反过来判:src/**/*.{vue,ts} 注释之外**含 CJK 即拦**,不枚举任何词。
i18n_cjk_gate() {
  if "$NODE_BIN" scripts/i18n-hardcoded-cjk-sentinel.mjs > "${VERIFY_LOG_PREFIX}-uni-i18n-cjk.log" 2>&1; then
    ok "$(tail -1 "${VERIFY_LOG_PREFIX}-uni-i18n-cjk.log")"
  else
    bad "页面/组件里有硬编码中文 — 搬进 src/i18n/messages/{en,zh,vi}.ts 三语同序,页面用 useT() 读"
    tail -12 "${VERIFY_LOG_PREFIX}-uni-i18n-cjk.log" | sed 's/^/        /'
  fi
}
i18n_cjk_gate

# ── 硬编码英文用户文案哨兵(2026-08-17)────────────────────────────────────────
# 上面那道门只判**中文**,英文那一面此前无人守(它最后一条红测把纯英文页面明确放行)。
# 实证代价:wallet-card.vue 的槽位行长期写成 `{{ n }} live · {{ m }} slots open`,
# 中文 / 越南语界面直出英文,456 格门一条都没响,是独立验收 agent 在越南语截图里肉眼发现的。
# 本门补这条轴:渲染位(模板文本节点 / 静态可见属性 / 插值展示位 / pages.json 标题)上
# 出现的每个英文词都必须被显式授权(ticker / 品牌 / 认证名 / 单位 / 格式掩码),否则拦。
# 判据形状是实测定的:script 里的字符串字面量有 15579 条候选,那条轴判不了,故不在判定面内。
i18n_en_gate() {
  # 日志名带 PID:多棵树并发跑同一道门时,固定名会让 `tail -1` 打印**别的树**那轮的总结行
  # (memory 里有实付案例:据末行判成 4 红、实为并发别人的)。判决本身取自退出码,不受影响。
  local glog="${VERIFY_LOG_PREFIX}-uni-i18n-en.$$.log"
  if "$NODE_BIN" scripts/i18n-hardcoded-en-copy-sentinel.mjs > "$glog" 2>&1; then
    ok "$(tail -1 "$glog")"
  else
    bad "页面/组件的渲染位上有硬编码英文用户文案 — 真文案搬进 src/i18n/messages/{en,zh,vi}.ts;技术词进 TECH_TOKENS;属性名进 NON_COPY_ATTRS;工程话写 i18n-en-ok: 理由"
    tail -14 "$glog" | sed 's/^/        /'
  fi
}
i18n_en_gate

# ── SVG 内文字源码门(P-121,2026-08-17)────────────────────────────────────────
# 模板里的 <text> 是 uni 的文本组件,写在 <svg> 里会编成 <uni-text>(不是合法 SVG 子元素)→ 0×0 静默不渲染,
# 源码看起来完全正常、i18n 三道门全绿。判据:svg 内禁 <text>(用 <SvgText>,src/components/svg-text.ts 渲染函数直出真 SVG text)
# + <SvgText> 只许在 svg 内 + 用了必 import(kebab/别名也认)+ 同族 uni 内置标签也禁 + uno.config 不许启用 attributify(它把 font-size="9.5" 劫持成 2.375rem、:opacity 劫持成 0.0025)
# + 判定面塌缩(0 个 svg 块 / 0 个 SvgText)判红。渲染面另有 svg_text_render_gate(运行时 bbox>0)。
svg_text_source_gate() {
  local glog="${VERIFY_LOG_PREFIX}-uni-svg-text-src.log"
  if "$NODE_BIN" scripts/svg-text-source-gate.mjs > "$glog" 2>&1; then
    ok "$(tail -1 "$glog")"
  else
    bad "<svg> 里有 <text>(编成 <uni-text> 不渲染)/ <SvgText> 用法或 attributify 豁免有误 —— node scripts/svg-text-source-gate.mjs 看明细"
    grep -E "^FAIL" "$glog" | head -8 | sed 's/^/        /'
  fi
}
svg_text_source_gate

# Key mirroring proves en/zh/vi agree with EACH OTHER, not that they cover every
# SKU. A product added to products.ts without a store.catalog entry silently
# falls back to English prose on the store card / detail / search (the exact leak
# the 2026-07-28 sweep closed) — assert id parity so the fallback stays dead code.
if "$NODE_BIN" -e '
  const fs=require("fs");
  const ts=require("typescript");
  const ids=[...fs.readFileSync("src/mock/products.ts","utf8").matchAll(/^\s{4}id:\s*"([^"]+)"/gm)].map(m=>m[1]);
  if(ids.length===0) throw new Error("no PRODUCTS ids parsed — sentinel is blind, fix the matcher");
  for(const loc of ["en","zh","vi"]){
    const src=fs.readFileSync(`src/i18n/messages/${loc}.ts`,"utf8");
    const ast=ts.createSourceFile(`${loc}.ts`,src,ts.ScriptTarget.Latest,true);
    const messages=ast.statements.filter(ts.isVariableStatement).flatMap(s=>s.declarationList.declarations)
      .find(d=>ts.isIdentifier(d.name) && d.name.text===loc)?.initializer;
    const field=(object,key)=>object && ts.isObjectLiteralExpression(object)
      ? object.properties.find(p=>ts.isPropertyAssignment(p) && p.name.text===key)?.initializer : undefined;
    const catalog=field(field(messages,"store"),"catalog");
    if(!catalog || !ts.isObjectLiteralExpression(catalog)) throw new Error(`${loc}.ts: store.catalog block not found`);
    const keys=new Set(catalog.properties.filter(ts.isPropertyAssignment).map(p=>p.name.text));
    for(const id of ids){
      if(!keys.has(id)) throw new Error(`${loc}.ts: store.catalog missing SKU "${id}"`);
    }
  }
  console.log(`product catalog copy covers all ${ids.length} SKUs x 3 locales`);
' >"${VERIFY_LOG_PREFIX}-uni-catalog-parity.log" 2>&1; then
  ok "$(cat "${VERIFY_LOG_PREFIX}-uni-catalog-parity.log")"
else
  bad "product catalog i18n parity"; head -5 "${VERIFY_LOG_PREFIX}-uni-catalog-parity.log" | sed 's/^/        /'
fi

# 上面三道 i18n 门整条轴是反的:都在查「中文有没有跑出词典」,没有一道查「英文有没有跑进
# 界面」。实付(P-109):4c32a50 把规格兜底改成 `?? "unavailable"` 五处,中文态渲染出
# 「你的手机 unavailable」等 4 处混排,三道门全绿。本门补这条轴 —— 服务端哨兵值不得当
# client fallback、不得在商品渲染面裸用。
if "$NODE_BIN" scripts/spec-sentinel-render-gate.mjs > "${VERIFY_LOG_PREFIX}-uni-spec-sentinel.log" 2>&1; then
  ok "$(tail -1 "${VERIFY_LOG_PREFIX}-uni-spec-sentinel.log")"
else
  bad "服务端规格哨兵被当兜底/裸渲染 — 走 t.store.specValueUnavailable 降级文案"
  tail -10 "${VERIFY_LOG_PREFIX}-uni-spec-sentinel.log" | sed 's/^/        /'
fi

# 只读源码的自检:提交快照单源、费率门、占位符过 fmt、时限来自配置、亮底文字走 on-brand。
echo -e "${C}[1.6] source selfchecks(withdraw-freeze · feegate · i18n-interp · slacopy · onbrand)${N}"
for sc in withdraw-freeze feegate i18n-interp slacopy onbrand; do
  if "$NODE_BIN" "scripts/selfcheck-$sc.mjs" >""${VERIFY_LOG_PREFIX}-uni-selfcheck-$sc.log"" 2>&1; then
    ok "selfcheck-$sc: $(grep -Eo '[0-9]+ pass / [0-9]+ fail' ""${VERIFY_LOG_PREFIX}-uni-selfcheck-$sc.log"" | tail -1)"
  else
    bad "selfcheck-$sc 有断言失败"; grep -E "FAIL|fail" ""${VERIFY_LOG_PREFIX}-uni-selfcheck-$sc.log"" | head -8 | sed 's/^/        /'
  fi
done

# 待支付会话 store(2026-08-16 pkg/ad checkout-cancel):「同账号至多一张活票」不变量 / CAS 跨标签页拒双开 /
# 钱路「落盘 / CAS 判决必须被消费」—— AST 门(审计 R4→R6 同族五次:返回值当语句丢掉)。扫钱路文件。
if node scripts/selfcheck-persist-verdict.mjs > "${VERIFY_LOG_PREFIX}-uni-persist-verdict.log" 2>&1; then
  ok "persist-verdict — $(tail -1 "${VERIFY_LOG_PREFIX}-uni-persist-verdict.log")"
else
  bad "persist-verdict:钱路上有落盘 / CAS / 资金原语的返回值被丢弃(node scripts/selfcheck-persist-verdict.mjs 看明细)"
  tail -20 "${VERIFY_LOG_PREFIX}-uni-persist-verdict.log" | sed 's/^/        /'
fi
echo -e "${C}[3] grep sentinels over src/${N}"
# React residue (should never survive a .tsx → .vue port)
sentinel_absent "no className= (use class=)"      'className='
sentinel_absent "no React hooks (useState/useEffect)" '\b(useState|useEffect|useRef|useMemo)\s*\('
sentinel_absent "no framer-motion import"           'from .framer-motion|<motion\.'
sentinel_absent "no JSX self-close div/span"        '</(div|span|button)>'
# Bare-text-in-<view> (PITFALLS P-026): a `<view>` with a direct text/`{{ }}`
# child renders on H5 (uni-view tolerates text nodes) but NOT on App native →
# the copy silently vanishes. vue-tsc + curl-compile + H5 self-check all miss
# it. Direct text under <view> must be wrapped in <text>. (Single-line form;
# multi-line cases caught in review.)
sentinel_absent "no bare {{ }} directly in <view>"  '<view[^>]*>\{\{[^}]+\}\}</view>'
# Pinia setup-store discipline (PITFALLS P-017): an explicit return-type
# annotation on the setup fn — defineStore("x", (): SomeStore => …) — conflicts
# with Ref unwrapping (state typed as a plain value ≠ the returned Ref<T>) →
# TS2740. Setup stores must let Pinia infer the return (cf. market/profile).
sentinel_absent "no defineStore setup return annotation" 'defineStore\(.*\(\): *[A-Za-z_]'
# 付款腿禁止定时器自动推进(2026-08-16 pkg/ad checkout-cancel):chain-payment.vue 曾用 12s setTimeout
# 模拟「网络看到入金」自动 emit("complete") —— 把「取消」变成 12 秒按钮、把用户推进一笔他没确认的扣款。
# 付款完成只能来自用户动作(我已完成支付)或服务端权威回读。判据:付款腿组件里 setTimeout/setInterval
# 的回调体(≤300 字符内)不得出现 emit("complete")。ceiling(如实):回调体超长或经变量间接 emit 抓不到,
# 运行时判据由 tester「扫码页停 60s 不自行推进」+ scripts/pending-checkout-runtime.mjs(停 15s 不推进)兜。
# ceiling 补充(2026-08-16 审计):文件名枚举(第三条腿要手动加进来)/ 变量间接 emit 抓不到;checkout.vue 里
# awaiting→confirmed 的 2.4s 定时器是用户点「我已完成支付」**之后**的 mock 结算腿,不在本门语义内。
# 红测:把 12s 定时器加回 chain-payment → 本门红。
pay_auto=$("$NODE_BIN" -e '
const fs=require("fs");const bad=[];
for (const f of ["src/components/store/chain-payment.vue","src/components/store/card-payment.vue"]) {
  if(!fs.existsSync(f)) { bad.push(f+": missing (payment leg component renamed? update the sentinel)"); continue; }
  const s=fs.readFileSync(f,"utf8"); const re=/set(?:Timeout|Interval)\(([\s\S]{0,300}?)emit\(\s*["'"'"']complete["'"'"']\s*\)/g; let m;
  while((m=re.exec(s))){ const line=s.slice(0,m.index).split(/\r?\n/).length; bad.push(f+":"+line+" timer-driven emit(\"complete\")"); }
}
if(bad.length){console.log(bad.join("\n"));process.exit(1)}' 2>&1)
if [ -z "$pay_auto" ]; then ok "payment leg never auto-completes (no timer-driven emit(\"complete\"))"; else bad "payment leg has a timer-driven complete (mock auto-arrival)"; echo "$pay_auto" | sed 's/^/        /'; fi
# 日期格式化必须跟**应用**语言,不跟设备/浏览器语言(P-096;合并重编号,勿与 P-097=server 退化混淆):toLocale* 不传 locale
# (无参 / undefined / [])= 跟浏览器走,应用 en + 浏览器 zh 时渲染 "Member since 2026年7月",
# 同字符串还会画进 proof 分享海报 canvas。Date 格式化一律传 src/i18n/format.ts 的 dateLocale()。
# 2026-08-15 skeptic 证伪后扩容:除「没传」三形态外,再禁 navigator.* 显式传设备语言、
# 禁字符串字面量 tag(Date 展示必须走 dateLocale() 单源;Number#toLocaleString("en-US") 不受影响,
# 该分支要求 Date 语境)、禁 Intl.DateTimeFormat 的 无参/undefined/[]/navigator 形态。
# ceiling(如实):① 折成多行的调用(grep 按行);② 变量持有的 Date 调裸 .toLocaleString()
# (与数字千分位同形,只兜内联 `new Date(…)` 惯用形);③ Number#toLocaleString()(千分位)有意不管;
# ④ Intl.DateTimeFormat 带字面 tag(钉死某语言、不跟应用语言)不拦,归 review 判断。
sentinel_absent "date toLocale* pins app locale (dateLocale())" 'toLocale(Date|Time)String\(\s*(\)|undefined|\[\s*\]|navigator\.|["'"'"'])|new Date\([^)]*\)\.toLocaleString\(\s*(\)|undefined|\[\s*\]|navigator\.|["'"'"'])|Intl\.DateTimeFormat\(\s*(\)|undefined|\[\s*\]|navigator\.)'
# reverse-ed / meta language must never leak into the product
sentinel_absent "no meta/ponzi words"               '庞氏|割韭菜|杀猪盘|跑路|ponzi|scam|反向教育|揭穿|conversion quest|funnel'
# Funnel-meta vocabulary must not leak into user-facing i18n copy. The sentinel
# above EXCLUDES /i18n/messages/ (to tolerate currency "conversion" + the upsell
# namespace key), so copy-level funnel jargon was blind-spotted there. This gate
# scans the message files directly for unambiguous funnel compounds + a bare
# "转化" value (currency reads 兑换/exchange in copy) → zero false positives.
# (added 2026-06-22: 转化→推荐 task surfaced 3 user-facing leaks past the gate.)
# 2026-08-15 追加「观察者视角」族(真实用户/Real users/Người dùng thật):proof.posterHint 曾以
# 「真实用户会把这种卡片发到…」解说套路 —— 产品要对用户直说,不许旁白解说用户行为。
i18n_meta=$(grep -rEnI '转化路径|转化门槛|转化率|转化漏斗|"转化"|conversion path|conversion gate|conversion funnel|conversion rate|真实用户|[Rr]eal users|Người dùng thật' src/i18n/messages 2>/dev/null | head -5)
if [ -z "$i18n_meta" ]; then ok "no funnel-meta in i18n copy (0 hits)"; else bad "funnel-meta leaked into i18n copy"; echo "$i18n_meta" | sed 's/^/        /'; fi
# 产品语义:NexGrid 出租 AI 算力,不做加密挖矿 —— 用户可见文案里的挖矿词族既是品牌语义错,
# 也是上架合规风险。现场 / 判据 / 两处刻意放行(en "Mine ({n})" = 我的;vi đào tạo = 培训)
# 与判据自检都在 scripts/mining-copy-gate.mjs 里说明。同型第二次:上一轮只删了单句、哨兵也只
# 钉死那单句(见下方 SPEC-4 段仍保留的那条),词族其余成员因此活了下来 → 本门改判整个词族。
if "$NODE_BIN" scripts/mining-copy-gate.mjs >"${VERIFY_LOG_PREFIX}-uni-mining-copy.log" 2>&1; then
  ok "$(cat "${VERIFY_LOG_PREFIX}-uni-mining-copy.log")"
else
  bad "crypto-mining vocabulary in i18n copy"; sed 's/^/        /' "${VERIFY_LOG_PREFIX}-uni-mining-copy.log"
fi
# copy hygiene: <text> renders raw — markdown tokens (**bold**, `code`) show as
# literal stars/backticks, and route-path literals violate the no-jargon rule.
# (added 2026-07-09: owner caught **直接版税** + `/team/binary` in how-page copy.)
# 🔴 2026-08-13 换成脚本门:原先是对**整个文件**做子串 grep,不剥注释 —— 在 i18n 文件里
# 写一句带 markdown 强调的中文注释就会判红,而它要守的是「用户看得到的文案」里不许有 markdown。
# 本仓记过这一族:子串哨兵必须先剥注释再匹配。新门只在**字符串字面量的值**里找,
# 并对「一条文案都没抠到」判红(候选集为 0 = 判据失效)。红测:文案里塞 → 红;注释里塞 → 绿。
if "$NODE_BIN" scripts/i18n-copy-residue-gate.mjs > "${VERIFY_LOG_PREFIX}-uniapp-i18n-residue.log" 2>&1; then
  ok "i18n 文案 markdown 残留门 — $(tail -1 "${VERIFY_LOG_PREFIX}-uniapp-i18n-residue.log")"
else
  bad "i18n 文案里有 markdown 残留 — node scripts/i18n-copy-residue-gate.mjs 看明细"
  grep -E "^(FAIL| )" "${VERIFY_LOG_PREFIX}-uniapp-i18n-residue.log" | head -8
fi
# 焦虑词哨兵(2026-08-15 pkg/zk):用户可见字符串禁内部运营/审查术语(人工审核/风控/审查/
# manual review/xét duyệt…)。同 residue 门惯例:剥注释只扫字符串值、候选下限判红;
# 确需保留的行(注销等破坏性流程)用 `anxiety-exempt: <理由>` 行内豁免,豁免清单随 PASS 输出供 review。
if "$NODE_BIN" scripts/anxiety-copy-gate.mjs > "${VERIFY_LOG_PREFIX}-uniapp-anxiety-copy.log" 2>&1; then
  ok "焦虑词哨兵 — $(head -1 "${VERIFY_LOG_PREFIX}-uniapp-anxiety-copy.log")"
else
  bad "用户可见文案命中焦虑/内部术语禁词 — node scripts/anxiety-copy-gate.mjs --list 看全量"
  grep -E "^(FAIL| )" "${VERIFY_LOG_PREFIX}-uniapp-anxiety-copy.log" | head -8
fi
# token discipline: no hardcoded v5 light hex in components (use var(--v5-*))
# 保留为「无豁免硬地板」:这 4 个是最核心的 token 值,任何形式都不许出现,连 allowlist 也不给。
# 全量覆盖(45 个 token × hex/rgb/rgba 三种写法 + 变 alpha 副本)由下面的 token_copy_gate 承担。
sentinel_absent "no hardcoded #0E48E6/#F4F1E9 hex"  '#0E48E6|#F4F1E9|#FF5A1F|#13141A'
# Bottom spacing (P-065, design system 02 §2.5): bottom bars, sheets and floating
# buttons take --nx-overlay-safe-bottom / --nx-overlay-bottom as their whole bottom
# value; a fixed amount stacked on env() or on a token is red. The shared tokens keep
# their declared contract. Named exceptions (chat input, content scroll reserves)
# are listed in SAFE_AREA_EXEMPT. Height calculations are a different concern.
safe_area_scan() {
"$NODE_BIN" <<'NODE'
const fs=require("fs"),path=require("path"),ts=require("typescript");
const {parse}=require("@vue/compiler-sfc"),postcss=require("postcss");
const tokens=fs.readFileSync("src/styles/tokens.css","utf8");
const spacing=new Map([...tokens.matchAll(/(--v5-space-\d+)\s*:\s*(\d+(?:\.\d+)?px)\s*;/g)].map(m=>[m[1],m[2]]));
const normalize=value=>value
  .replace(/var\(\s*(--v5-space-\d+)\s*\)/g,(all,key)=>spacing.get(key)??all)
  .replace(/env\(\s*safe-area-inset-bottom\s*(?:,\s*0(?:px)?\s*)?\)/g,"INSET")
  .replace(/\s*\+\s*/g,"+").replace(/\(\s*/g,"(").replace(/\s*\)/g,")").replace(/\s*,\s*/g,",")
  .replace(/max\(INSET,24px\)/g,"SAFE24").trim();
const tokenValues=name=>[...tokens.matchAll(new RegExp(name+"\\s*:\\s*([^;]+);","g"))].map(match=>normalize(match[1]));
const safeValues=tokenValues("--nx-overlay-safe-bottom"),bottomValues=tokenValues("--nx-overlay-bottom");
const overlayDefined=safeValues.length>0&&bottomValues.length>0
  && safeValues.every(value=>value==="SAFE24")
  && bottomValues.every(value=>value==="calc(16px+var(--nx-overlay-safe-bottom))");
const insetSource=/safe-area-inset-bottom|--nx-overlay-(?:safe-bottom|bottom)/;
// Named exceptions to the shared-token rule (file, rule selector). Each one is not the bottom
// distance of a bar, sheet or floating button, so a stacked value is intended there:
// - chat input containers own their safe area (02 §2.5); the composer is also proven above.
// - content scroll reserves (page padding-bottom / bar-space) keep the last row clear of a fixed
//   bar and only add scroll room.
// - the pending-payment card floats above the tab bar or a bottom bar; its 64px is that clearance.
// - the full-screen document preview pads its image area, which has no bottom control.
// The tab bar keeps its own Home Indicator spacer and declares no inset, so it never reaches here.
const SAFE_AREA_EXEMPT=[
  ["src/components/support/conversation-thread.vue",".nx-conv-composer"],
  ["src/components/support/conversation-thread.vue",".nx-conv-recovery-actions"],
  ["src/pages/daily/daily.vue",".dly"],
  ["src/pages/learn/course.vue",".learning-course"],
  ["src/pages/me/goals.vue",".growth-goals"],
  ["src/pages/me/payment-password.vue",".payment-pin-page"],
  ["src/pages/me/trial.vue",".trial-bar-space"],
  ["src/pages/register/success.vue",".rs-wrap"],
  ["src/pages/register/success.vue",".rs-wrap--gift"],
  ["src/pages/team/agent-applications.vue",".records-content"],
  ["src/components/purchase-payment-dialog.vue",".purchase-payment-resume"],
  ["src/pages/team/agent-application.vue",".detail-preview__stage"],
];
const bad=[];
const files=[];
(function walk(d){for(const f of fs.readdirSync(d)){const p=path.join(d,f),s=fs.statSync(p);
if(s.isDirectory())walk(p);else if(/\.(vue|css)$/.test(f))files.push([p,fs.readFileSync(p,"utf8")]);}})("src");
const parseTs=(text,file="safe-area.ts")=>{
  const ast=ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
  if(ast.parseDiagnostics.length)throw new Error(`${file}: ${ts.flattenDiagnosticMessageText(ast.parseDiagnostics[0].messageText," ")}`);
  return ast;
};
const binding=n=>(ts.isVariableDeclaration(n.parent)||ts.isParameter(n.parent)||ts.isFunctionDeclaration(n.parent)||ts.isClassDeclaration(n.parent)||ts.isEnumDeclaration(n.parent)
  ||ts.isImportSpecifier(n.parent)||ts.isImportClause(n.parent)||ts.isNamespaceImport(n.parent)||ts.isBindingElement(n.parent))&&n.parent.name===n;
const visit=(node)=>{const nodes=[];(function walk(n){nodes.push(n);ts.forEachChild(n,walk);})(node);return nodes;};
// ponytail: one complete composer chain, not a general data-flow solver. Unknown
// shapes stay red; local renames and quote/comment changes preserve this proof.
const proof=parseTs(`
const composerHost=ref<unknown>(null),composerSpace=ref(86),composerMeasured=ref(false);
const composerVisible=computed(()=>!props.closed&&!(props.failedSendLabel&&props.canDiscardSend));
const inputHeight=ref(24);
if(Number.isFinite(event.detail.height))inputHeight.value=Math.max(24,Math.min(144,event.detail.height));
composerSpace.value=inputHeight.value+62+(showInputLength.value?36:0)+(inputOverLimit.value?36:0)+(props.attachRetry?44:0);
composerMeasured.value=false;
const padding=composerVisible?(composerMeasured?composerSpace+'px':'calc('+composerSpace+'px + env(safe-area-inset-bottom))'):undefined;
function measureComposer(follow=followingTail){
  const owner=historyOwner(),epoch=++composerMeasureEpoch;
  void nextTick(()=>{
    if(epoch!==composerMeasureEpoch||!threadVisible.value||!composerVisible.value)return;
    const apply=(height:number|undefined)=>{
      if(epoch!==composerMeasureEpoch||!threadVisible.value||!composerVisible.value||owner!==historyOwner()||!height||!Number.isFinite(height))return;
      composerSpace.value=height;
      composerMeasured.value=true;
      if(follow&&followingTail&&!preparedHistory&&!pendingPosition)scrollToEnd();
      else scheduleBubblePositions();
    };
    const node=(composerHost.value as {$el?:HTMLElement}|null)?.$el??composerHost.value as HTMLElement|null;
    if(node?.getBoundingClientRect){apply(node.getBoundingClientRect().height);return;}
    if(typeof uni==='undefined'||!uni.createSelectorQuery)return;
    try{
      const query=uni.createSelectorQuery().in(threadInstance);
      query.select('.nx-conv-composer').boundingClientRect();
      query.exec(rows=>apply((rows[0] as UniApp.NodeInfo)?.height));
    }catch{}
  });
}
const threadInstance=getCurrentInstance();
const heightStyle={height:inputHeight+'px'};
function observeComposer(){
  composerResizeObserver?.disconnect();composerResizeObserver=undefined;invalidateComposerMeasure();measureComposer();
  const node=(composerHost.value as {$el?:HTMLElement}|null)?.$el??composerHost.value as HTMLElement|null;
  if(typeof ResizeObserver!=='undefined'&&node?.getBoundingClientRect){composerResizeObserver=new ResizeObserver(()=>measureComposer());composerResizeObserver.observe(node);}
}
const measuredList=listHost.value,measuredComposer=composerHost.value;
if(epoch!==bubbleMeasureEpoch||!threadVisible.value||owner!==historyOwner()||measuredList!==listHost.value||measuredComposer!==composerHost.value||!viewport?.height||viewport.top===undefined)return;
const composer=(composerHost.value as {$el?:HTMLElement}|null)?.$el??composerHost.value as HTMLElement|null;
apply(root.getBoundingClientRect(),Array.from(root.querySelectorAll('.nx-conv-bubble')).map(node=>node.getBoundingClientRect()),composer?.querySelector('.nx-conv-compose-field')?.getBoundingClientRect());
watch(()=>[historyOwner(),listHost.value,composerHost.value,threadVisible.value,composerVisible.value],()=>{
  cancelBubblePositions();bubblePositions.value={};composerLight.value=composerReflection(undefined,[]);void nextTick(scheduleBubblePositions);
},{flush:'sync'});
watch(composerHost,observeComposer,{flush:'post'});
onMounted(observeComposer);`);
const same=(actual,expected,names)=>{
  const aliases=new Map(names);
  const compare=(a,b)=>{
    if(!a||!b||a.kind!==b.kind)return false;
    if((ts.isPrefixUnaryExpression(b)||ts.isPostfixUnaryExpression(b))&&a.operator!==b.operator)return false;
    if(ts.isIdentifier(b)){
      if((ts.isPropertyAccessExpression(b.parent)||ts.isPropertySignature(b.parent)||ts.isPropertyAssignment(b.parent))&&b.parent.name===b)return a.text===b.text;
      if(binding(b)&&!aliases.has(b.text))aliases.set(b.text,a.text);
      return a.text===(aliases.get(b.text)??b.text);
    }
    if(ts.isStringLiteral(b)||ts.isNumericLiteral(b))return a.text===b.text;
    const ac=[],bc=[];ts.forEachChild(a,n=>{ac.push(n);});ts.forEachChild(b,n=>{bc.push(n);});
    return ac.length===bc.length&&ac.every((n,i)=>compare(n,bc[i]));
  };
  return compare(actual,expected);
};
const unwrap=n=>ts.isParenthesizedExpression(n)?unwrap(n.expression):n;
function composerProof(source,file){
  const allowed=new Set(),candidates=new Set();
  if(!file.endsWith(".vue")||!source.includes("paddingBottom"))return {allowed,candidates};
  const {descriptor,errors}=parse(source,{filename:file});
  if(errors.length)throw new Error(`${file}: ${errors[0]}`);
  const elements=[],expressions=[];(function walk(n){
    if(n.type===1){elements.push(n);for(const prop of n.props)for(const exp of [prop.exp,prop.arg?.isStatic?null:prop.arg])if(exp)expressions.push({exp,prop,owner:n});}
    if(n.type===5)expressions.push({exp:n.content});
    for(const c of n.children??[])walk(c);
  })(descriptor.template.ast);
  const ast=parseTs(descriptor.scriptSetup?.content??"",file),nodes=visit(ast);
  const attr=(el,name)=>el.props.find(p=>p.type===6&&p.name===name)?.value?.content;
  for(const el of elements)for(const style of el.props.filter(p=>p.type===7&&p.name==="bind"&&p.arg?.content==="style")){
    const expression=unwrap(parseTs(`(${style.exp.content})`).statements[0].expression);
    if(!ts.isObjectLiteralExpression(expression))continue;
    for(const property of expression.properties){
      if(!ts.isPropertyAssignment(property)||property.name.getText()!=="paddingBottom")continue;
      const outer=unwrap(property.initializer),inner=ts.isConditionalExpression(outer)?unwrap(outer.whenTrue):null;
      if(!inner||!ts.isConditionalExpression(inner))continue;
      const position=style.exp.loc.start.offset+property.name.getStart()-1;
      candidates.add(position);
      const measured=unwrap(inner.whenTrue);
      if(!ts.isIdentifier(outer.condition)||!ts.isIdentifier(inner.condition)||!ts.isBinaryExpression(measured)||!ts.isIdentifier(measured.left))continue;
      const names=new Map([["composerVisible",outer.condition.text],["composerMeasured",inner.condition.text],["composerSpace",measured.left.text]]);
      const decl=name=>nodes.filter(n=>ts.isVariableDeclaration(n)&&ts.isIdentifier(n.name)&&n.name.text===names.get(name));
      const space=decl("composerSpace");
      if(space.length!==1||!ts.isVariableDeclarationList(space[0].parent)||space[0].parent.declarations.length!==3)continue;
      names.set("composerHost",space[0].parent.declarations[0].name.getText());
      const writes=name=>nodes.filter(n=>ts.isBinaryExpression(n)&&n.operatorToken.kind>=ts.SyntaxKind.FirstAssignment&&n.operatorToken.kind<=ts.SyntaxKind.LastAssignment
        &&ts.isPropertyAccessExpression(n.left)&&ts.isIdentifier(n.left.expression)&&n.left.expression.text===names.get(name)&&n.left.name.text==="value");
      const sw=writes("composerSpace"),mw=writes("composerMeasured");
      if(sw.length!==2||mw.length!==2)continue;
      const measuredWrite=sw.find(n=>ts.isIdentifier(n.right)),fallback=sw.find(n=>n!==measuredWrite);
      const height=visit(fallback?.right??ast).find(n=>ts.isPropertyAccessExpression(n)&&n.name.text==="value"&&ts.isIdentifier(n.expression));
      if(!measuredWrite||!fallback||!height)continue;
      names.set("inputHeight",height.expression.text);
      let fn=measuredWrite;while(fn&&!ts.isFunctionDeclaration(fn))fn=fn.parent;
      if(!fn?.name)continue;
      names.set("measureComposer",fn.name.text);
      const scoped=visit(fn).find(n=>ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression)&&n.expression.name.text==="in");
      if(!scoped||!ts.isIdentifier(scoped.arguments[0]))continue;
      names.set("threadInstance",scoped.arguments[0].text);
      if(fn.parent!==ast||[space[0],decl("composerVisible")[0],decl("inputHeight")[0],decl("threadInstance")[0]].some(n=>n?.parent.parent.parent!==ast))continue;
      const expected=proof.statements;
      if(!same(space[0].parent.parent,expected[0],names)||!same(decl("composerVisible")[0]?.parent.parent,expected[1],names)
        ||!same(decl("inputHeight")[0]?.parent.parent,expected[2],names)||!same(property.initializer,expected[6].declarationList.declarations[0].initializer,names)
        ||!same(fn,expected[7],names)||!same(fallback.parent,expected[4],names)||!same(decl("threadInstance")[0]?.parent.parent,expected[8],names))continue;
      const block=fallback.parent.parent,index=block.statements?.indexOf(fallback.parent);
      if(index===undefined||index<0||!same(block.statements[index+1],expected[5],names))continue;
      const iw=writes("inputHeight"),approved=new Set([...sw,...mw,...iw]);
      if(iw.length!==2||!iw.every(n=>n.operatorToken.kind===ts.SyntaxKind.EqualsToken&&(n.right.getText()==="24"||same(n.parent.parent,expected[3],names))))continue;
      const imports=ast.statements.filter(ts.isImportDeclaration).filter(n=>n.moduleSpecifier.text==="vue"&&!n.importClause?.isTypeOnly)
        .flatMap(n=>n.importClause?.namedBindings?.elements??[]);
      const roles=new Set([...names].filter(([key])=>key!=="threadInstance").map(([,value])=>value)),globals=new Set(["ref","computed","nextTick","watch","getCurrentInstance","Number","Math","uni"]);
      const guarded=[];let depth=0,from=0;
      for(const directive of source.matchAll(/^[\t ]*(?:\/\/|<!--)\s*#(ifdef|ifndef|endif)\b.*$/gm)){
        if(directive[1]!=="endif"){if(depth++===0)from=directive.index;}
        else if(--depth===0)guarded.push([from,directive.index+directive[0].length]);
      }
      if(depth>0)guarded.push([from,source.length]);
      let valid=!nodes.some(n=>ts.isIdentifier(n)&&[...names.values()].includes(n.text)&&guarded.some(([a,b])=>a<=descriptor.scriptSetup.loc.start.offset+n.getStart()&&descriptor.scriptSetup.loc.start.offset+n.getStart()<b));
      for(const {exp,prop,owner} of expressions){
        const scanner=ts.createScanner(ts.ScriptTarget.Latest,true,ts.LanguageVariant.Standard,exp.content),refs=[];
        for(let token=scanner.scan();token!==ts.SyntaxKind.EndOfFileToken;token=scanner.scan())if(token===ts.SyntaxKind.Identifier&&roles.has(scanner.getTokenValue()))refs.push(scanner.getTokenPos());
        if(!refs.length||exp===style.exp&&refs.every(at=>property.initializer.getStart()-1<=at&&at<property.initializer.end-1))continue;
        if(!(owner?.tag==="textarea"&&prop.name==="bind"&&prop.arg?.isStatic&&prop.arg.content==="style"
          &&same(unwrap(parseTs(`(${exp.content})`).statements[0].expression),expected[9].declarationList.declarations[0].initializer,names)))valid=false;
      }
      const observers=ast.statements.filter(n=>ts.isFunctionDeclaration(n)&&n.name?.text==="observeComposer"&&same(n,expected[10],names));
      const bubble=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==="measureBubblePositions"),bubbleNodes=bubble?visit(bubble):[];
      const readers=expected.slice(11,15).map(model=>bubbleNodes.filter(n=>n.kind===model.kind&&same(n,model,names)));
      const watches=ast.statements.filter(n=>same(n,expected[15],names));
      if(observers.length!==1||watches.length!==1||readers.some(matches=>matches.length!==1)||!ast.statements.some(n=>same(n,expected[16],names)))valid=false;
      for(const alias of ["measuredComposer","composer"])if(bubbleNodes.filter(n=>ts.isIdentifier(n)&&n.text===alias).length!==2)valid=false;
      const hostReaders=[fn,...observers,...watches,...readers.flat()];
      for(const n of nodes.filter(n=>ts.isIdentifier(n)&&n.text===names.get("composerHost")&&!binding(n)&&ts.isPropertyAccessExpression(n.parent)))
        if(!hostReaders.some(reader=>reader.getStart()<=n.getStart()&&n.end<=reader.end))valid=false;
      for(const n of nodes.filter(n=>ts.isIdentifier(n)&&n.text==="observeComposer"))if(!binding(n)&&!(ts.isCallExpression(n.parent)
        &&(same(n.parent.parent,expected[16],names)||same(n.parent.parent,expected[17],names))))valid=false;
      if(decl("threadInstance").length!==1||nodes.some(n=>ts.isCallExpression(n)&&ts.isIdentifier(n.expression)&&n.expression.text==="eval"))valid=false;
      for(const name of roles)if(nodes.filter(n=>ts.isIdentifier(n)&&n.text===name&&binding(n)).length!==1)valid=false;
      for(const name of ["ref","computed","nextTick","watch","getCurrentInstance"])if(!imports.some(n=>!n.isTypeOnly&&n.name.text===name&&(n.propertyName??n.name).text===name))valid=false;
      for(const n of nodes.filter(ts.isIdentifier)){
        if(globals.has(n.text)&&binding(n)&&!imports.includes(n.parent))valid=false;
        if(n.text===names.get("threadInstance")&&!binding(n)&&!(ts.isCallExpression(n.parent)&&ts.isPropertyAccessExpression(n.parent.expression)&&n.parent.expression.name.text==="in"&&n.parent.arguments[0]===n))valid=false;
        if(globals.has(n.text)){let root=n;while(root.parent&&(ts.isPropertyAccessExpression(root.parent)||ts.isElementAccessExpression(root.parent)))root=root.parent;
          if(ts.isBinaryExpression(root.parent)&&root.parent.left===root&&root.parent.operatorToken.kind>=ts.SyntaxKind.FirstAssignment&&root.parent.operatorToken.kind<=ts.SyntaxKind.LastAssignment)valid=false;
          if(["Number","Math","uni"].includes(n.text)&&!binding(n)&&!(ts.isPropertyAccessExpression(n.parent)&&n.parent.expression===n)&&!ts.isTypeOfExpression(n.parent))valid=false;}
        if(!roles.has(n.text)||binding(n))continue;
        if(ts.isPropertyAccessExpression(n.parent)&&n.parent.expression===n&&n.parent.name.text==="value"){
          let access=n.parent;while(access.parent&&(ts.isPropertyAccessExpression(access.parent)||ts.isElementAccessExpression(access.parent)||ts.isAsExpression(access.parent)||ts.isParenthesizedExpression(access.parent)))access=access.parent;
          const parent=access.parent;
          if(ts.isBinaryExpression(parent)&&parent.left===access&&parent.operatorToken.kind>=ts.SyntaxKind.FirstAssignment&&parent.operatorToken.kind<=ts.SyntaxKind.LastAssignment&&!approved.has(parent))valid=false;
          if(ts.isPrefixUnaryExpression(parent)||ts.isPostfixUnaryExpression(parent))if(parent.operator===ts.SyntaxKind.PlusPlusToken||parent.operator===ts.SyntaxKind.MinusMinusToken)valid=false;
        }else if(n.text===names.get("measureComposer")){if(!ts.isCallExpression(n.parent)||n.parent.expression!==n)valid=false;}
        else if(!(n.text===names.get("composerHost")&&ts.isCallExpression(n.parent)&&same(n.parent.parent,expected[16],names)))valid=false;
      }
      const hosts=elements.filter(e=>attr(e,"ref")===names.get("composerHost"));
      if(hosts.length!==1||hosts[0].tag!=="view"||attr(hosts[0],"class")!=="nx-conv-composer"||hosts[0].props.some(p=>p.name==="style"||p.name==="bind"&&(!p.arg||!p.arg.isStatic)||p.arg?.content==="style"||p.arg?.content==="class"))valid=false;
      const pads=[];
      for(const [cssFile,text]of files.filter(([,text])=>text.includes("nx-conv-composer"))){
        const sheets=cssFile.endsWith(".css")?[text]:parse(text,{filename:cssFile}).descriptor.styles.filter(s=>cssFile===file||!s.scoped).map(s=>s.content);
        for(const sheet of sheets)postcss.parse(sheet).walkRules(rule=>{
          if(!rule.selector.includes("nx-conv-composer"))return;
          rule.walkDecls(d=>{if(/^padding(?:$|-bottom$|-block(?:-end)?$)/.test(d.prop))pads.push(d);if(/^(?:all|transform|zoom|scale)$/.test(d.prop))valid=false;});
        });
      }
      if(pads.length!==1||pads[0].parent.selector!==".nx-conv-composer"||pads[0].prop!=="padding-bottom"||normalize(pads[0].value)!=="calc(INSET+22px)")valid=false;
      if(valid)allowed.add(position);
    }
  }
  return {allowed,candidates};
}
for(const [p,source]of files){
const dynamic=composerProof(source,p);
for(const position of dynamic.candidates)if(!dynamic.allowed.has(position))bad.push(p.split(path.sep).join("/")+":"+source.slice(0,position).split("\n").length+" unproven dynamic composer spacing");
let offset=0;
for(const declaration of source.split(";")){
    const start=offset;
    offset+=declaration.length+1;
    if(!insetSource.test(declaration))continue;
    const properties=[...declaration.matchAll(/(?:^|[{\s,"\x27])(--nx-overlay-(?:safe-bottom|bottom)|padding[\w-]*|bottom)["\x27]?\s*:/g)];
    for(const [index,match] of properties.entries()){
    if(dynamic.allowed.has(start+match.index+match[0].indexOf(match[1])))continue;
    const raw=declaration.slice(match.index+match[0].length,properties[index+1]?.index).trim();
    if(!insetSource.test(match[1]+" "+raw))continue;
    const line=source.slice(0,start+match.index).split("\n").length;
    const quoted=raw.match(/^(["\x27])([^\r\n]*?)\1(?=\s*(?:[,}]|$))/);
    let value=normalize(quoted?quoted[2]:raw.replace(/["\x27]\s*\/?>[\s\S]*$/,"").replace(/}\s*$/,"").trim());
    if(match[1].startsWith("--nx-overlay-")){
      const expected=match[1]==="--nx-overlay-safe-bottom"?"SAFE24":"calc(16px+var(--nx-overlay-safe-bottom))";
      if(value===expected)continue;
      bad.push(p.split(path.sep).join("/")+":"+line+" invalid shared token "+match[1]);
      continue;
    }
    if(match[1]==="padding"||match[1]==="padding-block"||match[1]==="paddingBlock"){
      const sides=[];
      let depth=0,start=0;
      for(let at=0;at<=value.length;at++){
        if(at===value.length||(depth===0&&/\s/.test(value[at]))){
          if(at>start)sides.push(value.slice(start,at));
          start=at+1;
        }else if(value[at]==="(")depth++;
        else if(value[at]===")")depth--;
      }
      const logical=match[1]!=="padding";
      const bottomAt=logical?sides.length-1:sides.length<3?0:2;
      value=depth===0&&sides.length<=(logical?2:4)?(sides[bottomAt]??""):"";
      if(value&&!/INSET|SAFE24|safe-area-inset-bottom|--nx-overlay-(?:safe-bottom|bottom)/.test(value))continue;
    }
    // 02 §2.5: a bottom bar, sheet or floating button takes a shared token as its whole bottom value.
    // A fixed amount stacked on env() or on a token is red, whatever its size.
    if(overlayDefined&&/^var\(--nx-overlay-(?:safe-bottom|bottom)\)$/.test(value))continue;
    const where=p.split(path.sep).join("/");
    const before=source.slice(0,start+match.index),open=before.lastIndexOf("{");
    const selector=open>before.lastIndexOf("}")?before.slice(before.lastIndexOf("}")+1,open).replace(/^[\s\S]*<style[^>]*>/,"").replace(/\/\*[\s\S]*?\*\//g,"").split("{").pop().trim():"";
    if(SAFE_AREA_EXEMPT.some(([file,rule])=>file===where&&rule===selector))continue;
    bad.push(where+":"+line+" "+(selector&&!/[;\n=]/.test(selector)?selector:match[1])+" bottom must be var(--nx-overlay-safe-bottom) or var(--nx-overlay-bottom), got "+value);
}}}
if(!files.length)throw new Error("no safe-area source files scanned");
if(bad.length)console.log([...new Set(bad)].join("\n"));
NODE
}
if ! sa_bad=$(safe_area_scan 2>&1); then
  bad "safe-area scanner failed"
  printf "%s\n" "$sa_bad" | sed 's/^/        /'
elif [ -n "$sa_bad" ]; then
  bad "safe-area bottom spacing failed (P-065 / 02 §2.5 shared tokens)"
  printf "%s\n" "$sa_bad" | sed 's/^/        /'
else
  ok "safe-area bottom spacing uses the shared tokens (P-065 / 02 §2.5)"
fi
# Auth/onboarding bare pages must use one system-chrome owner. This catches the
# orthogonal failure where a new flow page looks fine but forgets the status bar,
# Home Indicator, or bottom safe-area reserve (P-069).
if "$NODE_BIN" <<'NODE' >"${VERIFY_LOG_PREFIX}-uni-auth-system-chrome.log" 2>&1
const fs = require("fs");
const path = require("path");
const flowDirs = ["onboarding", "login", "register", "ref", "session"];
const pages = [];
for (const dir of flowDirs) {
  const root = path.join("src/pages", dir);
  const walk = (current) => {
    for (const name of fs.readdirSync(current)) {
      const file = path.join(current, name);
      if (fs.statSync(file).isDirectory()) walk(file);
      else if (name.endsWith(".vue")) pages.push(file.split(path.sep).join("/"));
    }
  };
  walk(root);
}
function mountedShellSource(file) {
  const source = fs.readFileSync(file, "utf8");
  if (!/<template>\s*<PhoneOnboardingFlow\b/.test(source)) return source;
  const flow = source.match(/import PhoneOnboardingFlow from "@\/(components\/onboarding\/phone-onboarding-flow\.vue)"/);
  if (!flow) throw new Error(`${file}: missing mounted PhoneOnboardingFlow import`);
  return fs.readFileSync(path.join("src", flow[1]), "utf8");
}
for (const file of pages) {
  const source = mountedShellSource(file);
  if (!/<StandalonePageShell\b/.test(source) || !/import StandalonePageShell from "@\/components\/device\/standalone-page-shell\.vue"/.test(source)) {
    throw new Error(`${file}: missing StandalonePageShell`);
  }
}
const shell = fs.readFileSync("src/components/device/standalone-page-shell.vue", "utf8");
if (!/DeviceStatusBar/.test(shell) || !/DeviceHomeIndicator/.test(shell)) throw new Error("standalone shell chrome incomplete");
if (!/BOTTOM_SAFE_PADDING\s*=\s*"var\(--nx-overlay-safe-bottom\)"/.test(shell)) throw new Error("standalone shell bottom reserve must be var(--nx-overlay-safe-bottom), with no fixed px stacked on env()");
if (!/paddingBottom:\s*props\.reserveBottom\s*\?\s*BOTTOM_SAFE_PADDING\s*:\s*"0px"/.test(shell)) throw new Error("standalone shell no longer applies its bottom safe-area baseline");
const chassis = fs.readFileSync("src/components/app-chassis.vue", "utf8");
if (!/<DeviceHomeIndicator\s*\/>/.test(chassis)) throw new Error("AppChassis no longer shares DeviceHomeIndicator");
const homeIndicator = fs.readFileSync("src/components/device/device-home-indicator.vue", "utf8");
if (!/height:\s*var\(--nx-tray-bottom,\s*22px\)/.test(homeIndicator)) {
  throw new Error("DeviceHomeIndicator no longer reserves the --nx-tray-bottom spacer");
}
if (/::(?:before|after)|--v5-home-indicator/.test(homeIndicator)) {
  throw new Error("DeviceHomeIndicator must reserve space only and never paint a fake home-indicator bar");
}
const onboarding = mountedShellSource("src/pages/onboarding/estimator.vue");
const tokens = fs.readFileSync("src/styles/tokens.css", "utf8");
if (!/<StandalonePageShell\b[^>]*:top-inset="4"[^>]*:reserve-bottom="false"/.test(onboarding)
    || !/<view v-if="bar\.kind !== 'none'" class="ob-bar nx-glass-bar"[^>]*>[\s\S]*?data-system-chrome-primary/.test(onboarding)
    || !/\.ob-bar\s*\{[^}]*position:\s*fixed\s*;/.test(onboarding)
    || !/\.nx-glass-bar\s*\{[^}]*left:\s*12px\s*;[^}]*right:\s*12px\s*;[^}]*bottom:\s*var\(--nx-tray-bottom\)\s*;/.test(tokens)
    || !/--nx-tray-bottom:\s*max\(22px, calc\(var\(--nx-nav-buttons, 0px\) \+ 8px\)\)/.test(tokens)) {
  throw new Error("onboarding CTA no longer uses the shared fixed glass bar and its navigation-safe inset");
}
const success = fs.readFileSync("src/pages/register/success.vue", "utf8");
if (!/\.rs-footer\s*\{[^}]*padding-bottom:\s*var\(--nx-overlay-safe-bottom\)\s*;/.test(success)) {
  throw new Error("register-success CTA bottom must be var(--nx-overlay-safe-bottom), with no fixed px stacked on env()");
}
NODE
then
  ok "all bare login-entry pages share status bar + Home Indicator shell (P-069)"
else
  bad "bare login-entry system chrome contract"; sed 's/^/        /' "${VERIFY_LOG_PREFIX}-uni-auth-system-chrome.log"
fi
# ── SPEC-1 R7: factor reads device truth, never the viewing carrier ──
sentinel_present "SPEC-1 R7 online seam exported" src/lib/hashpower.ts 'export function isDeviceOnline'
sentinel_present "SPEC-1 R7 display/settle offline branch" src/lib/hashpower.ts '!input\.online'
sentinel_present "SPEC-1 R7 heartbeat typed" src/store/types.ts 'onlineHeartbeatAt'
sentinel_present "SPEC-1 R7 heartbeat freshest-wins merge" src/store/account-cloud.ts '"onlineHeartbeatAt"'
sentinel_present "SPEC-1 R7 settle reads device online" src/store/app.ts 'isDeviceOnline\(d, now\)'
sentinel_present "SPEC-1 R7 App stamps heartbeat" src/store/app.ts 'onlineHeartbeatAt: now'
sentinel_present "BUG 264 me summary uses activated device count" src/pages/me/me.vue 'activatedLabel.*n: activeCount\.value'
sentinel_present "BUG 264 legacy me card uses activated device count" src/components/me/my-devices-entry.vue 'activatedLabel.*n: activeCount\.value'
sentinel_present "BUG 264 wallet summary uses activated device count" src/components/me/wallet-card.vue 'walletSlotsLine.*active: visibility\.mask\(activeCount\.value'
if grep -nE 'd\.status === "online"|props\.device\.status === "online"' \
  src/components/home/device-slot.vue \
  src/components/earn/device-card-pc.vue \
  src/components/me/wallet-card.vue \
  src/components/me/my-devices-entry.vue \
  src/pages/me/me.vue \
  src/pages/me/proof.vue \
  src/pages/support/chat.vue >"${VERIFY_LOG_PREFIX}-uni-r7-ui-status.log" 2>&1; then
  bad "SPEC-1 R7 user-facing online state bypasses heartbeat seam"; sed 's/^/        /' "${VERIFY_LOG_PREFIX}-uni-r7-ui-status.log"
else
  ok "SPEC-1 R7 user-facing online state uses heartbeat seam"
fi
sentinel_present "wallet dev reset UI is DEV-only" src/pages/me/wallet-withdraw.vue 'import\.meta\.env\.DEV && options\?\.dev === "1"'
# z1 判决 A(2026-08-10):a8f57f4 把 guard 加强为 `PROD || remoteApiEnabled`,旧判据钉死
# 单条件整串被正常加强撞红。改锚「函数级 PROD 守卫 ≥2 处」(两个 _dev reset 都要有),
# 允许附加析取;剥注释防注释哄绿;0/1 处即红。
# 🔴 逐函数验,不数总数(z1 R2 独立审计:数总数会被「一个函数里写两遍守卫、另一个函数
# 守卫被删」骗过)。剥行注释与块注释,防注释里的守卫字面哄绿。
payout_guard_miss=""
payout_src=$(sed 's|/\*[^*]*\*/||g; s|//.*||' src/store/payout-address.ts | tr -d '\r')
for fn in _devClearRestrictions _devResetAddresses; do
  body=$(echo "$payout_src" | sed -n "/function ${fn}(/,/^  }/p")
  if [ -z "$body" ]; then
    payout_guard_miss="${payout_guard_miss}${fn}(函数体抠不到) "
  elif ! echo "$body" | grep -qE 'if \(import\.meta\.env\.PROD[^)]*\) return'; then
    payout_guard_miss="${payout_guard_miss}${fn}(无 PROD 守卫) "
  fi
done
if [ -z "$payout_guard_miss" ]; then
  ok "payout-address 两个 dev reset 各自函数体内都有 PROD 守卫(允许 || remoteApiEnabled 加强)"
else
  bad "payout-address dev reset PROD 守卫缺失: $payout_guard_miss"
fi
# mock 诊断横幅是**开发**信息面(工程话),按仓规不得上用户的屏。两条断言缺一不可:
#   ① 闸还在(删掉 `isDevBuild &&` 就红)② 文案没被搬回三语词典(搬回去就成了用户文案契约,
#   而词典是普通对象、摇不掉,会原样进生产包 —— 这正是上一版 DEV-gate 没闭合的那半)。
sentinel_present "staking mock notice is DEV-only" src/pages/staking/staking.vue 'v-if="isDevBuild && staking\.isMockMode"'
sentinel_present "exchange mock notice is DEV-only" src/pages/me/wallet-exchange.vue 'v-else-if="isDevBuild && !remoteApiEnabled"'
# 🔴 这条必须自己 grep:sentinel_absent 的默认排除清单里就有 /i18n/messages/,
#    用它来断言「词典里没有某个键」会永远 0 命中 —— 门看着绿,其实压根没扫词典。
mock_key_hits=$(grep -rn "mockModeNotice" src/i18n/messages src/pages src/components 2>/dev/null | head -5)
if [ -z "$mock_key_hits" ]; then ok "mock 诊断文案不在 i18n 契约里 (0 hits · 已扫 i18n/messages + pages + components)"
else bad "mock 诊断文案被搬回 i18n 词典 — 它是工程话,进词典就是用户文案契约,且词典对象摇不掉会原样进生产包"; echo "$mock_key_hits" | sed 's/^/        /'; fi
if grep -qE '5-15%|5-15%' src/i18n/messages/en.ts src/i18n/messages/zh.ts 2>/dev/null; then
  bad "staking disclosure understates 180d/365d principal penalties"
else
  ok "staking disclosure includes canonical high-tier penalties"
fi
if grep -qE 'simulation engine|simulated\. Real deployments|DEMO CONNECTION|Simulate linking|Simulate connection|模拟引擎|模拟生成|演示连接|模拟连接' src/i18n/messages/en.ts src/i18n/messages/zh.ts 2>/dev/null; then
  bad "user-facing copy exposes mock/simulation internals"
else
  ok "user-facing copy hides mock/simulation internals"
fi
if grep -qE 'mid-operation|运营中期' src/i18n/messages/en.ts src/i18n/messages/zh.ts 2>/dev/null; then
  bad "user-facing copy exposes internal product-phase labels"
else
  ok "user-facing copy hides internal product-phase labels"
fi
sentinel_present "daily sign-in atomic seam names canonical endpoint" src/pages/daily/daily.vue 'POST /api/faucet/sign-in'
sentinel_present "daily milestone atomic seam is honest TBD" src/pages/daily/daily.vue 'milestone-claim endpoint TBD'
# 🔴 2026-08-13 三条重锚:原先钉的是**组件注释**里的 `POST /api/quests/weekly/{tier1|tier2|bonus}`。
#   领奖已下沉到接口层(组件只调 `wq.claim(q)`),那三个路径全仓已无实现,注释也随之删掉 —— 判据过期。
#   重锚到端点**真正被写出来的地方**,而且钉的是**真实代码不是注释**:注释会漂,代码不会。
#   领奖端点现为 `/api/quests/{questCode}/claim`,状态端点为 `/api/quests/state`。
sentinel_present "weekly quest claim seam names canonical endpoint" src/api/quest-api.ts '/api/quests/\$\{encodeURIComponent'
sentinel_present "weekly quest state seam names canonical endpoint" src/api/quest-api.ts '/api/quests/state'
sentinel_present "event claim atomic seam is honest TBD" src/pages/events/events.vue 'event-claim endpoint TBD'
if grep -qE 'input\.carrier|carrier ===|getCarrier|from "@/lib/carrier"' src/lib/hashpower.ts 2>/dev/null; then
  bad "SPEC-1 R7 hashpower must not read/import view carrier"
else
  ok "SPEC-1 R7 hashpower reads device online, never view carrier"
fi
if grep -qE 'function settleDevice\([^)]*carrier' src/store/app.ts 2>/dev/null; then
  bad "SPEC-1 R7 settleDevice must not take carrier"
else
  ok "SPEC-1 R7 settleDevice factor is carrier-independent"
fi
if "$NODE_BIN" -e 'const s=require("fs").readFileSync("src/store/app.ts","utf8");const a=s.indexOf("export function settleDeviceBatch");const b=s.indexOf("const settled =",a);const c=s.indexOf("onlineHeartbeatAt: now",a);if(a<0||b<0||c<0||b>c)process.exit(1)' 2>/dev/null; then
  ok "SPEC-1 R7 stale gap settles before heartbeat refresh"
else
  bad "SPEC-1 R7 heartbeat refresh must happen after stale-gap settlement"
fi
sentinel_present "SPEC-1 hosted baseline present" src/lib/hashpower.ts 'H5_BASE_FACTOR'
sentinel_present "SPEC-1 carrier retained only as App heartbeat source" src/lib/carrier.ts '#ifdef APP-PLUS'
# settle-single-source: earnings accrue by WALL-CLOCK Δ via settleDevice (not tick-time / fixed window)
sentinel_present "SPEC-1 settle: settleDevice exists" src/store/app.ts 'function settleDevice'
sentinel_present "SPEC-1 settle: wall-clock lastSettledAt anchor" src/store/app.ts 'now - d\.lastSettledAt'
sentinel_present "SPEC-1 settle: Device.lastSettledAt typed" src/store/types.ts 'lastSettledAt'
# single accrual source: the baseRate accrual must appear EXACTLY once (no 2nd bypass)
SPEC1_ACC=$(grep -cE 'd\.baseRate \* lifeEff \* phoneFactor' src/store/app.ts 2>/dev/null)
if [ "$SPEC1_ACC" = "1" ]; then ok "SPEC-1 settle single-source: 1 accrual site"; else bad "SPEC-1 settle: expected 1 accrual site, found $SPEC1_ACC"; fi
# Device detail chain: owned-device instance id, registered route, expanded body.
sentinel_present "device detail page exists" src/pages/earn/device-detail.vue 'class="nx-device-detail'
sentinel_present "device detail route registered" src/pages.json 'pages/earn/device-detail'
sentinel_present "device detail defaults expanded" src/pages/earn/device-detail.vue 'const expanded = ref\(true\)'
sentinel_present "device detail rejects inactive inventory" src/pages/earn/device-detail.vue 'item\.activatedAt !== null'
sentinel_present "device card secondary controls are keyboard-accessible" src/components/earn/device-card-pc.vue '@keydown\.space\.stop\.prevent="toggleNetwork"'
sentinel_present "device quick menu is a modal dialog" src/components/earn/device-card-pc.vue 'aria-modal="true"'
sentinel_present "device quick menu traps focus" src/components/earn/device-card-pc.vue 'function trapMenuFocus'
sentinel_present "device quick menu traps native H5 keydown in capture phase" src/components/earn/device-card-pc.vue 'addEventListener\("keydown", onDocumentMenuKeydown, true\)'
sentinel_present "shared sub-page back is keyboard-accessible" src/components/sub-page-header.vue '@keydown\.enter\.prevent="onKeyboardActivate\(\$event, goBack\)"'
# ⚠️ 上面的 keyboard-accessible 哨兵是**枚举式**的:各盯死一个控件名 + 一个 handler 名。
# 2026-08-11 量面结果说明了枚举式判据的天花板 —— 它们守住 4 个控件,而当时全仓有 151 个
# 自造控件键盘不可达(覆盖率 3%)。构造性判据见文件末尾的 a11y_activate_gate:那道门遍历
# 「全仓每一个模板元素」,新控件天然落进判定域,不需要谁记得往这张清单里补一行。
# 这些保留:它们额外锁的是「这几个具体控件的具体行为别被改掉」,与构造性门不重叠;
# 但**不要再往这张清单里加新的**——加了也追不上问题面的增长速度。
# ── SPEC-7 风险簇/三桶/释放/提现 sentinels(推倒重写版 2026-07-02)──
# 契约层: 全参数寄存器 + 新增整改 key(R1/R2/R4)
sentinel_present "SPEC-7 risk cluster config typed" src/store/config-types.ts 'interface RiskClusterConfig'
sentinel_present "SPEC-7 release mode has no auto variant (R1)" src/store/config-types.ts '"attest_or_manual" \| "manual_only"'
sentinel_present "SPEC-7 free-slot binding gate typed (R4)" src/store/config-types.ts 'freeSlotRequiresBinding: boolean'
sentinel_present "SPEC-7 first-withdrawal-manual typed (R2)" src/store/config-types.ts 'firstWithdrawalManual: boolean'
sentinel_present "SPEC-7 new-address hold typed (R2)" src/store/config-types.ts 'newAddressHoldHours: number'
sentinel_present "SPEC-7 welcome gift lock mode typed" src/store/config-types.ts 'WelcomeGiftLockMode'
sentinel_present "SPEC-7 K4 dimension weights typed (R3)" src/store/config-types.ts 'dimensionWeights'
sentinel_present "SPEC-7 risk cluster seeded" src/mock/platform-config.ts 'releaseMode: "attest_or_manual"'
sentinel_present "SPEC-7 withdraw rules seeded" src/mock/platform-config.ts 'firstWithdrawalManual: true'
sentinel_present "SPEC-7 gift lock seeded" src/mock/platform-config.ts 'lockMode: "risk_bucket"'
# 引擎层: 身份注册表(独立于会话存储)+ 实时聚簇 + 释放 + 提现前置
sentinel_present "SPEC-7 risk registry isolated storage" src/store/risk-identity.ts 'nexgrid-risk-registry-v1'
sentinel_present "SPEC-7 registry tracks first withdrawal (R2)" src/store/risk-identity.ts 'hasWithdrawn'
sentinel_present "SPEC-7 registry tracks attestation" src/store/risk-identity.ts 'attestedOnlineMs'
sentinel_present "SPEC-7 realtime cluster evaluator (R5)" src/store/risk-cluster.ts 'export function evaluateAccountCluster'
sentinel_present "SPEC-7 multi-dimension clustering (R3)" src/store/risk-cluster.ts 'function dimensionHits'
sentinel_present "SPEC-7 bare identity enters watch (R3)" src/store/risk-cluster.ts 'bare-identity'
sentinel_present "SPEC-7 unbound free slot pends (R4)" src/store/risk-cluster.ts 'unbound-free-slot'
# 【z1 判决 C · 显式退役】「release ledger exists(nexgrid-earning-ledger-v1)」与
# 「cluster circuit breaker(clusterBreakerTripped)」两门删除:c37e642 起客户端释放引擎
# 整体让渡后端(earning-release.ts 只剩远端快照只读 shell),本地账本/熔断的主语已不存在。
# 替代防线:服务端下发 clusterRestricted(earnings-release-api 协议校验 + 新链
# hard-block-k1-runtime-contract 四条)+ 下面两条重锚 pin。服务端账本义务已记 HANDOFF。
sentinel_present "SPEC-7 release status served remotely (read-only client)" src/store/earning-release.ts 'refreshEarningsReleaseStatus'
sentinel_present "SPEC-7 server breaker flag protocol-validated" src/api/earnings-release-api.ts 'clusterRestricted'
sentinel_present "SPEC-7 release sources limited to attest|manual (R1)" src/store/earning-release.ts 'type ReleaseSource = "attest" \| "manual"'
if grep -qE 'releasedBy: *"(timer|auto)"' src/store/earning-release.ts 2>/dev/null; then
  bad "SPEC-7 release engine must not have a time/auto release source (R1)"
else
  ok "SPEC-7 release engine has no auto release source (R1)"
fi
sentinel_present "SPEC-7 eligibility reads live cluster (R5)" src/store/withdrawal-eligibility.ts 'evaluateAccountCluster\(key\)'
# 判定已下沉到 core(shell 只转发原始对象);断言跟着逻辑走,别 pin 在空壳上。
sentinel_present "SPEC-7 first withdrawal reviewed (R2)" src/store/withdrawal-eligibility-core.ts 'first-withdrawal-review'
sentinel_present "SPEC-7 new address hold routed (R2)" src/store/withdrawal-eligibility-core.ts 'new-address-hold'
# 消费层: 注册 / 结算 / 钱包 / 提现
sentinel_present "SPEC-7 register evaluates via engine" src/pages/register/register.vue 'evaluateRegistration\(prospectiveIdentity\(\)'
sentinel_present "SPEC-7 register honors signup gate" src/pages/register/register.vue 'assessment\.gateRoute !== "manual_or_reject"'
sentinel_present "SPEC-7 register OTP verify is async with loading state" src/pages/register/register.vue 'verifying\.value = true'
sentinel_present "SPEC-7 register review copy is reason-aware" src/pages/register/register.vue 'rewardReviewBodyUnbound'
sentinel_present "SPEC-7 register commits canonical account identity" src/pages/register/register.vue 'commitRegistration\(createdIdentity'
sentinel_present "SPEC-7 welcome gift routes through idempotent buckets (R6)" src/pages/register/register.vue 'creditRewardBucketOnce\(registration\.giftRef, registration\.giftRoute'
sentinel_present "SPEC-7 welcome gift claimed per canonical account" src/pages/register/register.vue 'ensureGiftClaim\(createdIdentity'
sentinel_present "SPEC-7 sponsorship tracks claimed accounts" src/store/sponsorship.ts 'giftClaimedByAccount'
# 新人礼金额可配(2026-07-03 主人批): 金额只从 platform config 读,本地常量禁存(CGM-F-020)
sentinel_present "SPEC-7 gift amounts read from config" src/store/sponsorship.ts 'rewards\.welcomeGift'
sentinel_present "SPEC-7 disabled gift fails closed with zero USDT" src/mock/platform-config.ts 'usdtAmount: 0'
sentinel_present "SPEC-7 disabled gift fails closed with zero NEX" src/mock/platform-config.ts 'nexAmount: 0'
if grep -rqE 'WELCOME_GIFT_USDT|WELCOME_GIFT_NEX' src/ 2>/dev/null; then
  bad "SPEC-7 gift amount local constants must not exist (config is single source)"
else
  ok "SPEC-7 no local gift amount constants (config-derived)"
fi
sentinel_present "SPEC-7 gift copy parameterized (zh)" src/i18n/messages/zh.ts '^[[:space:]]*claimCta: "[^"]*\{gift\}[^"]*"'
sentinel_present "SPEC-7 gift copy parameterized (en)" src/i18n/messages/en.ts '^[[:space:]]*claimCta: "[^"]*\{gift\}[^"]*"'
sentinel_present "SPEC-7 gift copy formats configured amounts" src/pages/ref/code.vue 'formatAmount\(giftUsdt\.value, "full"\).*formatAmount\(giftNex\.value, "full"\)'
sentinel_present "SPEC-7 gift copy includes positive USDT" src/pages/ref/code.vue 'if \(giftUsdt\.value > 0\) parts\.push\(.*label: "\$" \+ usdt'
sentinel_present "SPEC-7 gift copy includes positive UVT" src/pages/ref/code.vue 'if \(giftNex\.value > 0\) parts\.push\(.*label: nex \+ "\\u00A0UVT"'
sentinel_present "SPEC-7 gift copy inserts amount labels into CTA" src/pages/ref/code.vue 'fmt\(t\.value\.ref\.claimCta, \{ gift: giftParts\.value\.map\(\(part\) => part\.label\)\.join\(" \+ "\) \}\)'
sentinel_present "SPEC-7 settle reads live cluster (R5)" src/store/app.ts 'evaluateAccountCluster\(accountKey\.value\)'
sentinel_present "SPEC-7 settle buckets earnings" src/store/app.ts 'bucketUserEarnings'
# 【z1 判决 C · 假绿清理】原「settle journals ×2」「settle applies release engine」三门
# 删除:appendLedgerEntry / evaluateAttestRelease 在 c37e642 后是恒 no-op 空壳,钉空壳
# 调用点 = 绿着守死代码(哨兵假绿病,盯上重构后没人用的代码)。空壳本体是过渡脚手架,
# 由上方 read-only client pin + 新链契约接管。
sentinel_present "SPEC-7 settle accrues app attestation" src/store/app.ts 'recordAttestation\(accountKey\.value'
sentinel_present "SPEC-7 settle pauses on config sync failure" src/store/app.ts 'if \(cfgStore\.syncFailed\) return'
sentinel_present "SPEC-7 config sync-failed dev toggle prod-guarded" src/store/config.ts '_devSetConfigSyncFailed'
# The failure body is shared by the old retry panel and the current automatic recovery UI.
if "$NODE_BIN" -e '
const source=require("fs").readFileSync("src/components/me/wallet-overview.vue","utf8").replace(/<!--[\s\S]*?-->/g,"");
const template=source.match(/^\s*<template>([\s\S]*?)<\/template>\s*<script\b/)?.[1] ?? "";
const failed=template.match(/<view\s+v-if="configSyncFailed(?:\s*&&\s*!fundsAuthorityUnavailable)?"[^>]*>([\s\S]*?)<\/view>/)?.[1] ?? "";
process.exit(/<text\b[^>]*>\s*\{\{\s*t\.wallet\.syncFailedBody\s*\}\}\s*<\/text>/.test(failed) ? 0 : 1);
'; then
  ok "SPEC-7 wallet shows config sync failure state"
else
  bad "SPEC-7 wallet shows config sync failure state"
fi

# ── PAY-VN 越南支付架构(规格 PRD/specs/ 下的「越南支付架构规格 v1.0」· 2026-07-24)──
#    注:此处刻意不写规格文件名全称 —— 文件名带旧品牌前缀,写全会被本文件的 brand 哨兵抓,
#    而为它开白名单会因整行过滤放行一大片(见 no_oldbrand_check 处的红测记录)。
# 入金 = USDT(TRC20/ERC20/BEP20)+ VietQR 银行转账 + 卡;出金仅 USDT;BTC/ETH 充提已下线。
if grep -rnE '\b(BTC|Bitcoin|bc1q)\b' src/store/deposits-core.ts src/store/deposits.ts src/store/fx.ts src/store/fx-core.ts src/pages/me/wallet-topup.vue src/pages/me/wallet-withdraw.vue src/pages/me/wallet-address-rebind.vue src/components/me/deposit-bank-pane.vue src/components/store/chain-payment.vue src/pages/store/checkout.vue src/components/me/topup-card-form.vue >/dev/null 2>&1; then
  bad "PAY-VN BTC/Bitcoin 通道残留(充提已收窄仅 USDT 三网络)"
else
  ok "PAY-VN 支付面无 BTC 通道残留(仅 USDT×3)"
fi
sentinel_present "PAY-VN 通道枚举单源含 VietQR" src/store/types.ts 'bank-vietqr'
sentinel_present "PAY-VN 通道枚举单源含 BEP20" src/store/types.ts 'usdt-bep20'
sentinel_present "PAY-VN 链上通道费表单源" src/store/deposits-core.ts 'export const CHAIN_DEPOSIT_FEE_USDT'
sentinel_present "PAY-VN fx 牌价派生不缓存(computed)" src/store/fx.ts 'quoteRate = computed\(\(\) => computeQuoteRate'
# 换绑冻结的判定从 shell 的 isRebindFrozen() 调用改为 core 内联算(toRawFacts),断言改盯 core 的冻结闸本身。
sentinel_present "PAY-VN 换绑冻结下沉评估层(server-canonical)" src/store/withdrawal-eligibility-core.ts 'rebind-freeze'
# 卡轨四条(2026-07-27 audit:此前卡轨走统一入金账后一条哨兵都没有,改坏无人拦)。
# 记账口径最关键 —— 把 gross 塌回 credited 等于平台白送手续费,而纯逻辑 selfcheck
# 只加载 deposits-core,守不到 deposits.ts 里的记录三元组(变异测试实证全绿)。
sentinel_present "PAY-VN 卡轨记账口径(gross = 实扣额,非入账额)" src/store/deposits.ts 'grossAmountUsdt: cardChargeUsd\(credited\)'
sentinel_present "PAY-VN 卡轨账号守卫(授权等待期跨账号不落账)" src/store/deposits.ts 'expectedAccountKey !== boundKey'
sentinel_present "PAY-VN 入金主键查重(DP 号同日仅 9000 种)" src/store/deposits.ts 'function mintDepositId'
sentinel_present "PAY-VN 卡费整数域(半分边界不被浮点压低)" src/store/deposits-core.ts 'cents \* bps'
# Regression fixtures carry expected amounts; only the exact production FX core is exempt.
if grep -rnE --exclude='*.test.ts' --exclude='*test-support.ts' '26,?390' src/store/ src/components/me/ 2>/dev/null | grep -vqE '^src/store/fx-core\.ts:'; then
  bad "PAY-VN 硬编码牌价 26390(必须从 fx-core computeQuoteRate 派生)"
else
  ok "PAY-VN 无硬编码牌价(单源派生)"
fi

# FEAT-AUTH01 OTP 防轰炸闸门(PRD §4.6.2/§16.2.1;规格 PRD/specs/FEAT-AUTH01-otp-antibomb-gate.md)
sentinel_present "AUTH01 captcha ticket must be explicit (audit P0 fix)" src/store/auth-otp.ts '!!captchaTicket &&'
sentinel_present "AUTH01 cooldown rejects without minting new code" src/store/auth-otp.ts 'error: "rate_limited"'
sentinel_present "AUTH01 otpGate thresholds read from config" src/store/auth-otp.ts 'useConfig\(\)\.config\.otpGate'
sentinel_present "AUTH01 otpGate seeded in platform config" src/mock/platform-config.ts 'captchaAfterSends: 2'
sentinel_present "AUTH01 login send gated via store" src/pages/login/login.vue 'await otpSend\('
sentinel_present "AUTH01 register send gated via store" src/pages/register/register.vue 'await otpSend\('
sentinel_present "AUTH01 login verify via store" src/pages/login/login.vue 'await otpVerify\('
sentinel_present "AUTH01 register verify via store" src/pages/register/register.vue 'await otpVerify\('
sentinel_present "AUTH01 captcha fail cap single-source" src/components/captcha-slider.vue 'MAX_CAPTCHA_FAILS'
if grep -qE 'const RESEND_SECONDS' src/pages/login/login.vue src/pages/register/register.vue 2>/dev/null; then
  bad "AUTH01 resend seconds local constants must not exist (otpGate config is single source)"
else
  ok "AUTH01 no local resend-seconds constants (config-derived)"
fi
# FEAT-AUTH03 注册场景滑块前置(规格 PRD/specs/FEAT-AUTH03-register-captcha-always.md)
# z1 判决 A:captchaAlwaysScenes 已出种子进 compat 运行时默认(819a6da/c37e642),
# 值 pin 改由 selfcheck-config-compat 对**合成后的有效配置**行为断言(种子显式覆盖掉
# "register" 一样红);此处只留接线哨兵(下方三条不动)。
# 接线门:判定必须出现在 otpSend 函数体内(剥注释后)。sed 函数头带左括号锚定(防
# otpSendXxx 前缀撞名假绿),截取后剥 // 注释 —— 注释里的同名文本不算接线(红测 b1
# 实抓:decision 注释在函数体内,不剥注释时删掉真判定门仍绿)。文件级 grep 抓不住
# 「判定挪出 otpSend 但仍留在文件里」的形态(quota_claim_before_create 同族)。
# 函数头改名/提取为空时 lines=0 按红处理(fail-closed)。
auth03_body=$(sed -n '/^export async function otpSend(/,/^}/p' src/store/auth-otp.ts | sed 's|//.*||')
auth03_body_lines=$(printf '%s\n' "$auth03_body" | grep -c .)
if [ "$auth03_body_lines" -gt 0 ] && printf '%s' "$auth03_body" | grep -q 'captchaAlwaysScenes\.includes(scene)'; then
  ok "AUTH03 scene-forced captcha wired inside otpSend body (scanned $auth03_body_lines code lines)"
else
  bad "AUTH03 captchaAlwaysScenes.includes(scene) not inside otpSend body (code lines=$auth03_body_lines; 判定未接线或被挪出函数体)"
fi
# UI→store 第三段接线 pin(pkg-i 审查 P2):register 页发码调用点必须字面传 "register"
# 场景(剥 // 注释,防注释诱饵)。漂成 "login"/变量时产品回退到阈值规则而 store 层
# 探针/接线门全绿 —— quota_claim_before_create 同族「判定对 ≠ 接上」缺口的 UI 段。
# 注:login.vue 传 sceneAtRequest 变量是双场景页(login/reset)合法形态,不在 pin 范围。
if sed 's|//.*||' src/pages/register/register.vue | grep -qF 'otpSend(phoneAtRequest, "register"'; then
  ok 'AUTH03 register.vue passes literal "register" scene to otpSend (comment-stripped)'
else
  bad 'AUTH03 register.vue otpSend scene wiring drifted (expect literal otpSend(phoneAtRequest, "register" after comment strip)'
fi
# FEAT-AUTH02 已注册手机号分流：账号目录是唯一事实源；验证码通过后才可发现
# 老号进入既有登录链后，目标页 toast 必须持续展示可读提示。运行时链放在下方 H5
# browser gate。
sentinel_present "AUTH02 phone account directory exists" src/store/auth-account.ts 'AUTH_ACCOUNT_STORAGE_KEY'
sentinel_present "AUTH02 OTP exchanges verified old number" src/store/auth-otp.ts 'exchangeVerifiedSignIn'
sentinel_present "AUTH02 registered-number handoff uses destination toast" src/pages/register/register.vue 'toast\.info\(t\.value\.register\.accountExistsTitle'
# Accept the old inline toast or the mounted shared host, never an unrelated live-region keyword.
if "$NODE_BIN" -e '
const fs=require("fs");
const read=file=>fs.readFileSync(file,"utf8").replace(/<!--[\s\S]*?-->/g,"");
const template=source=>source.match(/^\s*<template>([\s\S]*?)<\/template>\s*<script\b/)?.[1] ?? "";
const live=attrs=>/\srole="status"/.test(attrs) && /\saria-live="polite"/.test(attrs) && /\saria-atomic="true"/.test(attrs);
const source=read("src/components/global-ui.vue"), markup=template(source);
const inline=markup.match(/<view\b([^>]*\sv-for="t in ui\.toasts"[^>]*)>([\s\S]*?)<\/view>/);
if(inline && live(inline[1]) && /<text\b[^>]*>\s*\{\{\s*t\.title\s*\}\}\s*<\/text>/.test(inline[2])
  && /<text\b[^>]*>\s*\{\{\s*t\.description\s*\}\}\s*<\/text>/.test(inline[2])) process.exit(0);
const code=(source.match(/<script\b[^>]*>([\s\S]*?)<\/script>/)?.[1] ?? "").replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,"");
if(!/^\s*import ToastHost from "@\/components\/toast-host\.vue";\s*$/m.test(code)
  || !/<ToastHost\s+v-if="showBusinessOverlays"\s*\/>/.test(markup)) process.exit(1);
const host=template(read("src/components/toast-host.vue")).match(/^\s*<view\b([^>]*)>([\s\S]*)<\/view>\s*$/);
process.exit(host && live(host[1]) && /v-if="shown && ui\.activeToast"/.test(host[2])
  && /<text\b[^>]*>\s*\{\{\s*ui\.activeToast\.title\s*\}\}\s*<\/text>/.test(host[2])
  && /<text\b[^>]*>\s*\{\{\s*ui\.activeToast\.description\s*\}\}\s*<\/text>/.test(host[2]) ? 0 : 1);
'; then
  ok "AUTH02 handoff toast is assistive-technology announced"
else
  bad "AUTH02 handoff toast is assistive-technology announced"
fi
sentinel_present "AUTH02 sign-in rejects an unregistered phone identity" src/auth/complete-sign-in.ts '"account_not_found"'
sentinel_present "AUTH02 legacy risk migration seals schema2 barrier" src/store/risk-identity.ts 'sealLegacyRiskRegistryForAuthDirectory'
sentinel_present "AUTH02 sponsorship is rebound per account" src/lib/account-scope.ts 'useSponsorship\(\)\.bindAccount\(accountKey\)'
sentinel_present "AUTH02 sponsorship stores bindings per account" src/store/sponsorship.ts 'bindingsByAccount'
sentinel_present "AUTH02 dev bridge is entrypoint DEV-gated" src/main.ts 'if \(import\.meta\.env\.DEV\)'
sentinel_present "SPEC-7 wallet pending bucket info sheet" src/components/me/wallet-overview.vue 'pendingSheetTitle'
sentinel_present "SPEC-7 risk reason dict single-source in lib" src/lib/risk-reason-text.ts 't\.wallet\.riskReasons'
sentinel_present "SPEC-7 risk reason dict carries PAY04 rebind codes" src/lib/risk-reason-text.ts '"new-address-large-amount"'
sentinel_present "SPEC-7 payment-instrument overuse mapped (en)" src/i18n/messages/en.ts '"payment-instrument-overuse"'
sentinel_present "SPEC-7 payment-instrument overuse mapped (zh)" src/i18n/messages/zh.ts '"payment-instrument-overuse"'
sentinel_present "SPEC-7 dev bridge is DEV-gated" src/lib/spec7-dev-bridge.ts 'if \(!import\.meta\.env\.DEV\) return'
sentinel_present "SPEC-7 earning buckets typed" src/store/types.ts 'interface EarningBuckets'
sentinel_present "SPEC-7 user carries earningBuckets" src/store/types.ts 'earningBuckets: EarningBuckets'
sentinel_present "SPEC-7 legacy account snapshots receive bucket defaults" src/store/app.ts 'withDefaultEarningBuckets'
sentinel_present "SPEC-7 wallet page reads earning buckets" src/components/me/wallet-overview.vue 'app\.user\.earningBuckets'
sentinel_present "SPEC-7 wallet card reads earning buckets" src/components/me/wallet-card.vue 'app\.user\.earningBuckets'
# z1 判决 A:2026-07-31「上限=总余额」规则被 D5 server-canonical 新规则取代 ——
# 可提上限 =(总余额 − 服务端 held 两桶)× policy.balanceMaxRatio,且 clusterRestricted /
# 无快照 / 无 policy 三态一律 fail-closed 归 0。判据钉四个承重构件,不钉整串表达式。
# 🔴 必须剥注释再判(z1 R2 独立审计):不剥的话「旧口径备查」式注释就能让四个构件全命中,
# 而实现里 fail-closed 已被删光 —— 资金路径上的注释哄绿。同文件 payout / AUTH03 两块的家法。
wd_avail_src=$(sed -n '/const preRatioWithdrawable = computed/,/const minWithdrawable = computed/p' src/pages/me/wallet-withdraw.vue | sed 's|//.*||' | tr -d '\r')
wd_avail_miss=""
[ -n "$wd_avail_src" ] || wd_avail_miss="${wd_avail_miss}computed-block-missing "
echo "$wd_avail_src" | grep -q 'clusterRestricted) return 0' || wd_avail_miss="${wd_avail_miss}cluster-zero "
echo "$wd_avail_src" | grep -q 'if (!buckets) return 0' || wd_avail_miss="${wd_avail_miss}nobuckets-zero "
echo "$wd_avail_src" | grep -q 'balanceMaxRatio ?? 0' || wd_avail_miss="${wd_avail_miss}ratio-failclosed "
echo "$wd_avail_src" | grep -q 'Math.max(0,' || wd_avail_miss="${wd_avail_miss}held-subtract-clamp "
echo "$wd_avail_src" | grep -q 'computeWithdrawalMaximum(preRatioWithdrawable.value, ratio)' || wd_avail_miss="${wd_avail_miss}ratio-application "
if [ -z "$wd_avail_miss" ]; then
  ok "withdraw available fail-closed(cluster→0 · 无快照→0 · ×ratio??0 · max(0,余额−held))"
else
  bad "withdraw available fail-closed 缺件: $wd_avail_miss"
fi
# 钱包展示面口径(2026-07-31 立门 → 2026-08-11 主人拍板"标签分离"后改判据)。
#
# 🔴 原判据只有「两处必须同读 usdtBalance」,并在注释里声称"三处同源=总余额"。
#    但提现页的 maxWithdrawable 早已不是总余额(= (总余额−held两桶)×balanceMaxRatio,
#    且三态 fail-closed 归 0),于是这道门**反而把口径分裂锁死了**:值一致的假象保住了,
#    而两边标签都写「可提现」、数却恒不相等(后端缺席时提现页恒 0,钱包页两万四)。
#    → 拍板结论不是把数值统一(那要么钱包页 fail-closed 归 0、要么提现页放宽到总余额
#      架空风控扣留),而是**标签分离**:钱包页显示总余额、但不许自称「可提现」。
#    故本门现在守两面:① 值仍是总余额(原判据,保留);② 标签不含「可提现」语义(新增)。
withdrawable_source_parity() {
  local miss=""
  grep -qE 'const usdt = computed\(\(\) => app\.user\.usdtBalance\)' src/components/me/wallet-card.vue || miss="${miss}wallet.vue "
  grep -qE 'const usdt = computed\(\(\) => app\.user\.usdtBalance\)' src/components/me/wallet-card.vue || miss="${miss}wallet-card.vue "
  if [ -z "$miss" ]; then ok "wallet surfaces show total balance (app.user.usdtBalance)";
  else bad "wallet surface value source DRIFT — still on old bucket: $miss"; fi
  # 标签面:显示总余额没问题,标签**不许叫「可提现」** —— 那是提现页那个数的名字。
  # 判据写成语义禁令(禁止某个词义),不枚举具体文案 —— 换句话说改文案可以,改回
  # 「可提现」不行。样本量同时校验:key 少了/被改名 → 判据失锚,必须红而不是静默全过。
  local label_lines label_n bad_labels
  label_lines=$(grep -n 'usdtBalance: "' src/i18n/messages/zh.ts src/i18n/messages/en.ts src/i18n/messages/vi.ts 2>/dev/null | tr -d '\r')
  label_n=$(printf '%s\n' "$label_lines" | grep -c 'usdtBalance: "')
  bad_labels=$(printf '%s\n' "$label_lines" | grep -E '可提现|Withdrawable|có thể rút')
  if [ "${label_n:-0}" -ne 6 ]; then
    bad "usdtBalance 标签样本量应为 6(zh/en/vi × wallet+me),实得 ${label_n:-0} — 判据已失锚,先修判据"
  elif [ -n "$bad_labels" ]; then
    bad "钱包展示面标签仍自称「可提现」,而它显示的是总余额(与提现页可提额恒不等)"
    printf '%s\n' "$bad_labels" | sed 's/^/        /'
  else
    ok "wallet balance label carries no 「可提现」 claim (sample 6/6: zh/en/vi × wallet+me)"
  fi
  # 反向面(2026-07-31 审计 P1):上面只验「新写法在」,不验「旧写法不在」—— 若有人在这三个
  # 文件里顺手加一处引用旧桶的辅助展示(主 computed 仍正确),上面照样全绿而页面口径已分裂。
  local stale
  stale=$(grep -nE '(earningBuckets|buckets(\.value)?)\.withdrawableUsdt' \
    src/components/me/wallet-overview.vue src/components/me/wallet-card.vue src/pages/me/wallet-withdraw.vue 2>/dev/null | head -4)
  if [ -z "$stale" ]; then ok "no stale withdrawable-bucket reads in wallet surfaces (0 hits)";
  else bad "stale withdrawable-bucket read resurfaced (口径分裂面)"; echo "$stale" | sed 's/^/        /'; fi
}
withdrawable_source_parity
sentinel_present "SPEC-7 withdraw page consumes eligibility engine" src/pages/me/wallet-withdraw.vue 'from "@/store/withdrawal-eligibility"'
sentinel_present "SPEC-7 withdraw submit re-evaluates async at submit (R5)" src/pages/me/wallet-withdraw.vue 'await requestWithdrawalEligibility'
sentinel_present "SPEC-7 withdraw submit uses fresh route" src/pages/me/wallet-withdraw.vue 'fresh\.route'
sentinel_present "SPEC-7 withdraw timeout does not debit" src/pages/me/wallet-withdraw.vue 'riskCheckTimeoutTitle'
sentinel_present "SPEC-7 withdraw shows held buckets line" src/pages/me/wallet-withdraw.vue 'heldReviewChip'
sentinel_present "SPEC-7 tracking maps risk reasons via i18n" src/pages/me/wallet-withdraw-tracking.vue 'riskReasonLines\(t\.value'
sentinel_present "SPEC-7 tracking has frozen hold variant" src/pages/me/wallet-withdraw-tracking.vue 'routeHeldFrozenTitle'
# (原「SPEC-7 pairing registers payment instrument」哨兵随旧配对机制删除,2026-08-05 包 E。
#  新模型的地址登记走 payout-address → recordWithdrawAddressUse,由 selfcheck-fastlane 接线门覆盖。)
# z1 判决 A:客户端扣款链整删(c37e642),「reject 不扣款」改三层守:
# ① 页面提交前 reject 闸;② API 回包白名单不含 reject(服务端若回 reject 即协议错);
# ③ store 提交函数结构上不再写任何余额字段(负向断言,candidates 缺失即红)。
sentinel_present "SPEC-7 reject route blocks before submit (page gate)" src/pages/me/wallet-withdraw.vue 'fresh\.route === "reject"'
wd_routes_src=$(sed -n '/const allowedRiskRoutes = new Set/,/\]);/p' src/api/withdrawal-api.ts | sed 's|//.*||' | tr -d '\r')
# 🔴 白名单在场 ≠ 白名单被消费(z1 R2 独立审计:摘掉校验行,白名单常量照样在)。
# 两条合取:① 白名单不含 reject;② parseSubmission 真的拿它拒单。
wd_routes_used=$(sed 's|//.*||' src/api/withdrawal-api.ts | tr -d '\r' | grep -cE '!allowedRiskRoutes\.has\(')
if [ -n "$wd_routes_src" ] && ! echo "$wd_routes_src" | grep -q '"reject"' && [ "${wd_routes_used:-0}" -ge 1 ]; then
  ok "SPEC-7 API risk-route whitelist has no reject 且被消费(拒单点 ×${wd_routes_used})"
else
  bad "SPEC-7 allowedRiskRoutes 白名单缺失/含 reject/未被消费(块 ${#wd_routes_src} 字节,消费点 ${wd_routes_used:-0})"
fi
wd_submit_body=$(sed -n '/async function submitWithdrawal(/,/^  }/p' src/store/app.ts | tr -d '\r')
if [ -n "$wd_submit_body" ] && ! echo "$wd_submit_body" | grep -qE 'usdtBalance *[-+:=]|earningBuckets:'; then
  ok "SPEC-7 submitWithdrawal never debits locally(函数体 $(echo "$wd_submit_body" | wc -l) 行无余额写入)"
else
  bad "SPEC-7 submitWithdrawal 函数体缺失或出现余额写入(本地扣款禁复活)"
fi
# z1 判决 A:「风控路由→队列状态」映射换输入源 —— 服务端 status 经 canonicalStatus()
# 白名单映射(FROZEN→frozen 等),未知值必须抛协议错(禁静默降级为 submitted)。
wd_status_src=$(sed -n '/function canonicalStatus(/,/^}/p' src/api/withdrawal-api.ts | sed 's|//.*||' | tr -d '\r')
wd_status_miss=""
[ -n "$wd_status_src" ] || wd_status_miss="fn-missing "
echo "$wd_status_src" | grep -q '"FROZEN"' || wd_status_miss="${wd_status_miss}frozen "
echo "$wd_status_src" | grep -q '"REVIEW_PENDING"' || wd_status_miss="${wd_status_miss}review-pending "
echo "$wd_status_src" | grep -q 'WITHDRAWAL_STATUS_INVALID' || wd_status_miss="${wd_status_miss}unknown-throws "
if [ -z "$wd_status_miss" ]; then
  ok "SPEC-7 server status maps to queue status (canonicalStatus + 未知值抛错)"
else
  bad "SPEC-7 canonicalStatus 缺件: $wd_status_miss"
fi
# 【z1 判决 C · 显式退役】「落盘余额复核 ×2」与「提现扣款 clamp ≥0」两门删除:
# c37e642 起客户端不再本地扣款/落盘提现(submitWithdrawal 只镜像服务端回单),
# 这两门守的操作主语已不存在;并发透支收敛 = 服务端事务 + idempotencyKey。
# 🔴 幂等键 ≠ 并发闸(错题集同款)—— 服务端事务内重读余额的义务已记 HANDOFF。
# 购买链(debitBalance)的姊妹 clamp 仍在,由下面 P0 neg-balance 两门继续守。
sentinel_present "debit clamps withdrawable <= usdt (purchase path)" src/store/app.ts 'withdrawableUsdt: Math\.min\('
# 负余额不变量(2026-07-10 P0): 购买共用 debitBalance 减总余额时必 clamp 可提额度 ≤ 剩余
# 总余额。【z1 判决 C】原第二门「submitWithdrawal 总余额兜底」删除:本地扣款不存在后,
# 超余额请求不再能破坏客户端状态(页面 fail-closed 上限拦 + 服务端 reservation 拒),
# 兜底主语灭失。debitBalance 的 clamp 照守。
sentinel_present "P0 neg-balance: debit clamps withdrawable<=balance" src/store/app.ts 'withdrawableUsdt: Math\.min\(buckets\.withdrawableUsdt, nextUsdt\)'
# merge 层(2026-07-10 审计补): account-cloud 把余额字段当独立加法计数器三路累加,多端并发
# 扣款合并会把总余额扣穿为负 / 可提额度虚高;写盘前必过资金不变量收口(clamp ≥0 + withdrawable
# ≤ balance),补住 debitBalance 单会话 clamp 管不到的这条旁路(2 个独立审计 + 复现脚本证实)。
sentinel_present "P0 neg-balance: account-cloud has fund-invariant clamp" src/store/account-cloud.ts 'function clampAccountFundInvariants'
sentinel_present "P0 neg-balance: merge writes clamped snapshot" src/store/account-cloud.ts 'const merged = clampAccountFundInvariants\(rawMerged\)'
# z1 判决 A:金额有效性守卫随本地扣款链移除,用户流上的守卫在页面层(拒 ≤0 + 输入剥非
# 数字截 2 位);store 直调透传的残余缺口 = 服务端拒非法 amount 的义务,已记 HANDOFF。
sentinel_present "P0 neg-balance: page rejects non-positive amount" src/pages/me/wallet-withdraw.vue 'if \(amount <= 0\) return'
sentinel_present "P0 neg-balance: amount input strips non-numeric" src/pages/me/wallet-withdraw.vue 'replace\(/\[\^0-9\.\]/g, ""\)'
# 2026-08-03 提现资金 2×P1:①费用快照必须与权威配置交叉核对(自洽三元组不再放行,权威值走
# config 纯函数单源);②失败提现退款必须连已烧 NEX 一起退(独立幂等键 refund-nex:)。
# 行为固定靶 + 剥注释接线门在 selfcheck-withdrawfee.mjs(⑥⑦);这两条是快速哨兵层,pin 完整
# 调用形态(短串会在注释里出现,pin 短串必被哄绿)。
# z1 判决 A:5 参交叉核对活在页面提交链(确认后、submit 前),第 5 参权威源从 config
# 纯函数换成服务端 policy;store 侧不再报价。判据钉页面调用形态 + 权威源。
sentinel_present "P1 fee snapshot cross-checks policy authority (page, 5-arg)" src/pages/me/wallet-withdraw.vue 'withdrawalPolicy\.value\?\.networkConfirmFeeUsd \?\? null'
# 2026-08-11 幂等 P0:唯一允许的豁免是**重放**(`!pending &&`)—— 重放送的是首次那份冻结
# body,服务端按冻结的 policyVersion 定价 = 用户当初确认过的那个价;拿今天的费率复验上一次
# 的报价,费率一变就恒不成立,只会让未收口的那笔永远收不了口。判据只放行这一个前缀,
# 换任何别的条件(`!foo &&`)照红,防止「加个开关就把门关了」。
sentinel_present "P1 fee snapshot guard sits in submit chain (replay-exempt only)" src/pages/me/wallet-withdraw.vue 'if \((!pending && )?!quoteStillValid\(snap\.fee, snap\.offset, snap\.network\)\)'
sentinel_present "P1 failed-withdrawal refunds burned NEX via own idem key" src/store/app.ts 'creditRewardBucketOnce\("refund-nex:" \+ wd\.id, "withdrawable", 0, burnedNex\)'
# 脏金额守卫覆盖门(补④):credit/debit × USDT/NEX 四个余额原语必须全带 NaN/负数守卫,
# 否则 debitNex(-x) 会因 `bal < -x` 恒 false 反向增币、脏 amount 污染余额成 NaN。
nex_guard_sites=$(grep -cE '!Number\.isFinite\(amount\) \|\| amount < 0' src/store/app.ts)
if [ "${nex_guard_sites:-0}" -ge 4 ]; then
  ok "P0 dirty-amount: credit/debit × USDT/NEX all reject NaN/negative (×$nex_guard_sites)"
else
  bad "P0 dirty-amount: money primitive missing finite guard (only ${nex_guard_sites:-0}/4)"
fi
# 单源门(补⑤):提现劝阻卡 APY 必须读 STAKING_APY 主表,不硬编码镜像(防 Round-7 式漂移)。
sentinel_present "single-source: stake-alt APY reads STAKING_APY (no hardcoded mirror)" src/components/me/stake-alternative-card.vue 'STAKING_APY\['
# client 零推进: 旧全局推进函数必须已收编为 _dev 前缀(仅 pass 路由)
sentinel_present "SPEC-7 demo advance is _dev-prefixed" src/store/app.ts 'function _devAdvanceWithdrawal'
if grep -qE 'function advanceWithdrawal\(' src/store/app.ts 2>/dev/null; then
  bad "SPEC-7 un-prefixed advanceWithdrawal must not exist (client never advances)"
else
  ok "SPEC-7 no un-prefixed withdrawal advancing"
fi
if [ -f src/store/withdrawal-risk.ts ]; then
  bad "SPEC-7 legacy withdrawal-risk.ts must stay deleted (rewritten as withdrawal-eligibility)"
else
  ok "SPEC-7 legacy withdrawal-risk.ts removed"
fi
# 🔴 剥注释再判,且用 '(' 收尾:新函数名 advanceWithdrawalArrival 是旧禁用串的**超集**,
# 不加这两道会被文件头注释里的一句说明误命中而假红(审计实测)。
if sed 's|//.*||; s|<!--.*-->||' src/pages/me/wallet-withdraw-tracking.vue 2>/dev/null | grep -q 'app\.advanceWithdrawal('; then
  bad "SPEC-7 tracking page must not auto-advance withdrawals"
else
  ok "SPEC-7 tracking page is display-only"
fi
# FEAT-WD01b 到账推进(2026-07-31 规则收窄,签字 plan T6):
# 原 SPEC-7 写「client 零推进」,现允许**一条**推进路径 —— 到达建单时就已承诺的
# estimatedCompletion 后,把 pass 路由推进到 confirmed。人工/延迟/冻结/异常终态永不推进。
# 判定全在 withdrawal-arrival-core 的纯函数里(selfcheck-arrival 55 条行为断言 + 4 路红测),
# 这里只守「推进入口唯一且接的是那个纯函数」——判定守得再严,接错地方一样白守。
# ⚠️ sentinel_present 的 pattern 走 grep -E,括号是分组不是字面量 —— 必须转义,
# 否则哨兵恒假红(本条第一版就这么栽了)。
# ── app-route-single-reader:App.vue 路由读取口唯一(2026-08-07 同形越权洞族根治)──
# 守门/会话驱逐/任务播种全部经 readCurrentRoute 单一读取口(自带 hash 兜底 + 归一化)。
# 曾因「读取函数有两个:一个冷启动返回空、一个返回不同形原文」在三处判据上各咬一口。
# 判据构造性:App.vue 全文(含注释)页面栈原语/地址栏 hash 各只许出现 1 次(都在读取口内),
# 旧双读口函数名必须绝迹 —— 注释里也别写这些字面量,写「页面栈」即可。
# ⚠️ 保护范围如实声明(独立审查 2026-08-07 指出):本哨兵只收口 App.vue 的**守卫判据**;
#    global-ui / milestone-celebration / app-chassis / sub-page-header / tradein-sheets 另有
#    5 份组件级读取口(纯展示/导航用,非权限资金判据),不在本哨兵内 —— 收口它们是独立后续包。
# ⚠️ 计数用 -o 按**出现次数**:grep -c 数的是行数,同一行塞两个读取口不会涨数(审查构造性击穿过)。
arsr_pages=$(grep -o "getCurrentPages" src/App.vue | wc -l | tr -d '[:space:]' || true)
arsr_hash=$(grep -oE "location\.hash" src/App.vue | wc -l | tr -d '[:space:]' || true)
arsr_orh=$(grep -o "readCurrentRouteOrHash" src/App.vue | wc -l | tr -d '[:space:]' || true)
if [ "${arsr_pages:-0}" = "1" ] && [ "${arsr_hash:-0}" = "1" ] && [ "${arsr_orh:-0}" = "0" ]; then
  ok "app-route-single-reader(页面栈原语=1 · hash 兜底=1 · 旧双读口=0)"
else
  bad "app-route-single-reader(页面栈原语=${arsr_pages} 期望1 · hash=${arsr_hash} 期望1 · 旧双读口=${arsr_orh} 期望0)"
fi
# 2026-08-11:advanceArrival 多了第三个必填参数「谁是权威」(服务端权威时 client 不自推)。
# 这条只守「全表扫 + 每笔都过同一个纯函数」,不钉死实参写法;权威闸本身由
# selfcheck-arrival 第 0 节 + funds-server-sandbox-contract 行为门守。
sentinel_present "WD01b 到账推进入口唯一(App 层驱动 · 全表扫)" src/store/app.ts 'prev\.map\(\(w\) => advanceArrival\(w, now,[^)]*\) \?\? w\)'
sentinel_present "WD01b 到账推进由 App 层轮询 + onShow 驱动" src/App.vue 'advanceWithdrawalArrival\(\)'
# 扫 store 与页面两层,并容忍冒号后无空格的写法(两处都被审计红测穿过)。
adv_sites=$(grep -rcE --include='*.ts' --include='*.vue' --exclude='*.test.ts' 'status: *"confirmed"' src/store src/pages 2>/dev/null | awk -F: '{s+=$2} END {print s+0}')
# 🔴 必须 == 1,不能写 <= 1:0 处意味着推进整个没了,那也是坏的。
# 判据里「候选为空」要当失败处理,否则判据一失效就变成永远绿(踩过多次)。
if [ "${adv_sites:-0}" -eq 1 ]; then
  ok "WD01b 恰有一处把提现置为 confirmed(推进路径单源,样本 ${adv_sites})"
else
  bad "WD01b 有 ${adv_sites} 处把提现置为 confirmed(应恰为 1)—— 0=推进丢失,>1=路径散了(单源在 withdrawal-arrival-core.advanceArrival)"
fi
if grep -q 'app\.creditBalance(gift\.usdt)' src/pages/register/register.vue 2>/dev/null; then
  bad "SPEC-7 register gift must not credit USDT balance directly (R6)"
else
  ok "SPEC-7 register gift not directly credited to balance (R6)"
fi
# 【已退役 2026-07-31】原反向哨兵禁止提现页读总余额 —— 那是「充值本金不可提」时代的判据,
# 规则变更后读总余额恰是正解(见上面的 withdraw page available 哨兵)。
# 它真正防的 P0 是「可提额度 > 总余额仍放行 → 余额变负」,那道防线是 app.ts 的总余额门,
# 由下面的 P0 neg-balance 哨兵继续守。此处改守新不变量:held 两桶不得混入可提口径。
if grep -qE 'maxWithdrawable[^\n]*(pendingReviewUsdt|bonusLockedUsdt)' src/pages/me/wallet-withdraw.vue 2>/dev/null; then
  bad "withdraw available must exclude held buckets (pending_review / bonus_locked)"
else
  ok "withdraw available excludes held buckets"
fi
if grep -q 'nexBalance: +(user.value.nexBalance + positiveNexDelta)' src/store/app.ts 2>/dev/null; then
  bad "SPEC-7 settle must not credit NEX balance outside buckets"
else
  ok "SPEC-7 settle NEX route goes through buckets"
fi
# 双端配置契约 parity:当前真实 App platform-config/API ↔ PC server-canonical clients。
# 旧 admin mock compute-config.ts 已从真实 PC 删除,禁止以不存在的 mock 或默认值伪造 parity。
PLATFORM_CONFIG_PARITY="$ADMIN_ROOT/scripts/platform-config-contract-parity.mjs"
if [ ! -f "$PLATFORM_CONFIG_PARITY" ]; then
  bad "SPEC-7 platform-config/API parity script not found at $PLATFORM_CONFIG_PARITY"
else
  parity_arg="$PLATFORM_CONFIG_PARITY"
  app_root_arg="$PROJECT_DIR"
  if [ "$($NODE_BIN -p 'process.platform' 2>/dev/null)" = "win32" ] && command -v wslpath >/dev/null 2>&1; then
    parity_arg=$(wslpath -w "$PLATFORM_CONFIG_PARITY")
    app_root_arg=$(wslpath -w "$PROJECT_DIR")
  fi
  if NEXION_UNIAPP_ROOT="$app_root_arg" "$NODE_BIN" "$parity_arg" > "${VERIFY_LOG_PREFIX}-spec7-platform-config-parity.log" 2>&1; then
    ok "SPEC-7 platform-config/API parity (real App platform config + PC E6/K1/K2 contracts)"
  else
    bad "SPEC-7 platform-config/API parity failed — current App $PROJECT_DIR and PC $ADMIN_ROOT must expose the same server-owned contract"
    tail -25 "${VERIFY_LOG_PREFIX}-spec7-platform-config-parity.log" | sed 's/^/        /'
  fi
fi
# 双端参数 key parity: uniapp 配置契约 ↔ admin main 活源(2026-08-15 改锚,单独立项)。
# 原 mock 参数寄存器已死(admin main 2c477b4 进 .trash;含全键 defaultVal
# 的寄存器只活在 admin 非 main 分支,与 wd02 契约锚无交集分支 → 原门在 main 族恒红)。
# 现锚 main 活源:riskCluster 11 键 → k-client.ts;lockMode → h-client.ts;K3 提现前置 /
# K4 聚簇权重 12 键 main 前端尚未落地(只在 PRD),admin 侧断言降为域锚脚本里的升级哨兵
# (落地即红,提醒接进比对),uniapp 侧契约照旧 24 键全量必含。
# 键清单三处消费(key 循环 / 域锚脚本 argv / 覆盖度门)同源于下面两个变量,勿另抄。
SPEC7_RISKCLUSTER_KEYS="freePhoneSlotsPerCluster duplicateAccountPendingFrom duplicateAccountFreezeFrom pendingReleaseHours appAttestationReleaseHours maxSignupPerIp24h maxAccountsPerDevice maxAccountsPerPaymentInstrument clusterFreezeSuggestThreshold releaseMode freeSlotRequiresBinding"
SPEC7_OTPGATE_KEYS="resendSeconds captchaAfterSends otpTtlSeconds maxVerifyAttempts captchaTicketTtlSeconds"
SPEC7_ADMIN_PENDING_KEYS="minWithdrawableUsdt sameAddressRoute firstWithdrawalManual newAddressHoldHours serverDeviceId ipBucket withdrawAddress paymentInstrument sponsor uaFingerprint signupTiming weakSignalClusterThreshold"
ADMIN_K_CLIENT="$ADMIN_ROOT/lib/admin/k-client.ts"
ADMIN_H_CLIENT="$ADMIN_ROOT/lib/admin/h-client.ts"
if [ ! -f "$ADMIN_K_CLIENT" ] || [ ! -f "$ADMIN_H_CLIENT" ]; then
  bad "SPEC-7 parity: admin main 活源缺失(k-client:$([ -f "$ADMIN_K_CLIENT" ] && echo ok || echo MISS) h-client:$([ -f "$ADMIN_H_CLIENT" ] && echo ok || echo MISS))at $ADMIN_ROOT/lib/admin"
else
  parity_miss=""
  for k in $SPEC7_RISKCLUSTER_KEYS lockMode $SPEC7_ADMIN_PENDING_KEYS; do
    grep -q "$k" src/store/config-types.ts || parity_miss="${parity_miss}uniapp:$k "
  done
  for k in $SPEC7_RISKCLUSTER_KEYS; do
    grep -q "$k" "$ADMIN_K_CLIENT" || parity_miss="${parity_miss}admin:$k "
  done
  grep -q "lockMode" "$ADMIN_H_CLIENT" || parity_miss="${parity_miss}admin:lockMode "
  if [ -z "$parity_miss" ]; then
    ok "SPEC-7 param key parity (uniapp config-types 24 键 ↔ admin k-client/h-client 活源;K3/K4 12 键升级哨兵在域锚脚本)"
  else
    bad "SPEC-7 param key parity missing: $parity_miss"
  fi
  # 双端参数「值」parity → 域锚版:uniapp seed ∈ admin 允许值域/枚举白名单。
  # admin main 已 server-canonical(前端无 defaultVal,字面权威在真后端 DB,本机无仓),
  # 字面级比对的 admin 侧对象消亡 —— 降级语义 / 抓漂范围 / 恢复字面级的条件,见
  # scripts/spec7-admin-domain-parity.mjs 头注释。红测已验:越域 / 假键 / 锚缺失均红。
  # 历史沿革仍有效的部分:z1 判决 A(2026-08-10)captchaAlwaysScenes 出种子进 compat
  # 运行时默认,由 selfcheck-config-compat 行为门看住,不在本键清单。
  if "$NODE_BIN" scripts/spec7-admin-domain-parity.mjs "$ADMIN_ROOT" "$SPEC7_RISKCLUSTER_KEYS" "$SPEC7_OTPGATE_KEYS" \
       > "${VERIFY_LOG_PREFIX}-uni-spec7-admin-domain.log" 2>&1; then
    ok "SPEC-7 param value parity·域锚(seed ∈ admin 域/白名单;$(tail -1 "${VERIFY_LOG_PREFIX}-uni-spec7-admin-domain.log" | tr -d '\r'))"
  else
    bad "SPEC-7 param value parity·域锚失败 — node scripts/spec7-admin-domain-parity.mjs 看明细"
    grep "^FAIL" "${VERIFY_LOG_PREFIX}-uni-spec7-admin-domain.log" | head -8 | sed 's/^/        /'
  fi
  # 值 parity 覆盖度自守(z1 判决 A:硬计数改集合等式,与循环键清单同源):种子块键集
  # 必须与循环键清单完全相等 —— 种子加键没进循环、循环钉着种子已删的键、任一侧提取为空,
  # 都在这里红(2026-07-14 对抗审查 D 项缺口的构造性版本)。
  # 值起始 [^{] 过滤:块首行「riskCluster: {」自己也长得像键,不滤会多出幽灵键(红测实锤)。
  # 🔴 但它同时把**对象值的键**一起滤掉了(z1 R2 对抗审计 P1-13):新增
  #    `deviceFingerprint: { salt, ttlDays }` 这类参数在两侧键集里都看不见 → 静默不进
  #    值 parity 循环,正是 captchaAlwaysScenes 那次的同型。故再加一道:块内**所有**
  #    顶层键(含对象值)必须 = 循环键集 ∪ 显式登记的对象值键(下面登记表当前为空)。
  SPEC7_OBJECT_VALUE_KEYS=""   # 形如 "deviceFingerprint tierWeights";登记即须写明谁在守它的值
  seed_rc_keys=$(sed -n '/riskCluster: {/,/},/p' src/mock/platform-config.ts | grep -E '^\s+\w+: [^{]' | grep -oE '^\s+\w+:' | tr -d ' :\r' | sort)
  seed_og_keys=$(sed -n '/otpGate: {/,/},/p' src/mock/platform-config.ts | grep -E '^\s+\w+: [^{]' | grep -oE '^\s+\w+:' | tr -d ' :\r' | sort)
  seed_all_keys=$(sed -n '/riskCluster: {/,/},/p;/otpGate: {/,/},/p' src/mock/platform-config.ts \
    | grep -E '^\s+\w+:' | grep -oE '^\s+\w+:' | tr -d ' :\r' | grep -vE '^(riskCluster|otpGate)$' | sort -u)
  loop_all_keys=$(printf '%s\n%s\n%s\n' "$SPEC7_RISKCLUSTER_KEYS" "$SPEC7_OTPGATE_KEYS" "$SPEC7_OBJECT_VALUE_KEYS" | tr ' ' '\n' | grep -v '^$' | sort -u)
  unwatched=$(comm -23 <(echo "$seed_all_keys") <(echo "$loop_all_keys"))
  # 🔴 空集必红:抽不到键(文件读不到 / 块形状变了)时上面的差集恒空 → 会假绿。
  #    这条守卫是自己红测时发现的:cwd 漂了一次,判据就静默全过。
  if [ "$(echo "$seed_all_keys" | grep -c .)" -lt 10 ]; then
    bad "SPEC-7 参数键集抽取失败(只抽到 $(echo "$seed_all_keys" | grep -c .) 个,应 ≥10)—— 判据失效必红,禁空集全过"; fails=1
  elif [ -z "$unwatched" ]; then
    ok "SPEC-7 无脱管参数(含对象值键:种子顶层键集 ⊆ 循环键集 ∪ 对象值登记表)"
  else
    bad "SPEC-7 有参数脱离值 parity 看管(多半是对象/数组值的新键,判据的历史盲区):$(echo $unwatched)——补进循环或登记进 SPEC7_OBJECT_VALUE_KEYS 并写明谁守它的值"
  fi
  loop_rc_keys=$(echo "$SPEC7_RISKCLUSTER_KEYS" | tr ' ' '\n' | sort)
  loop_og_keys=$(echo "$SPEC7_OTPGATE_KEYS" | tr ' ' '\n' | sort)
  if [ -n "$seed_rc_keys" ] && [ -n "$seed_og_keys" ] && [ "$seed_rc_keys" = "$loop_rc_keys" ] && [ "$seed_og_keys" = "$loop_og_keys" ]; then
    ok "SPEC-7 value parity coverage(种子键集==循环键集:riskCluster $(echo "$seed_rc_keys" | grep -c .) + otpGate $(echo "$seed_og_keys" | grep -c .))"
  else
    bad "SPEC-7 value parity coverage 键集不等 —— seed(rc)=[$(echo $seed_rc_keys)] loop(rc)=[$(echo $loop_rc_keys)] seed(og)=[$(echo $seed_og_keys)] loop(og)=[$(echo $loop_og_keys)]"
  fi
fi
# ── FEAT-WD02 网络确认费逐键 parity ──
# z1 判决 A(2026-08-10):networkConfirmFeeUsd 已出种子进 compat 运行时默认(819a6da),
# 文本提取器按设计红(判据失效必红,没白跑)。比对迁入 selfcheck-config-compat 行为门:
# 取「合成后的有效值」逐键 vs admin-ops 契约锚(路径双候选 + 锚缺失必红 + 键数覆盖度照守)。
# ── SPEC-2 电脑算力 sentinels ──
spec2_pc_gpu_kind_coverage() {
  local miss=""
  grep -q '"pc-gpu"' src/store/types.ts || miss="${miss}DeviceKind "
  grep -q '"pc-gpu"' src/store/device-types.ts || miss="${miss}device-types "
  grep -q '"pc-gpu"' src/components/earn/device-card-pc.vue || miss="${miss}device-card-icon "
  if [ -z "$miss" ]; then ok "SPEC-2 pc-gpu kind coverage (types/specs/icons)";
  else bad "SPEC-2 pc-gpu kind coverage missing: $miss"; fi
}
spec2_pc_gpu_kind_coverage
# 🗑 2026-08-13 退役:原哨兵钉 `if (IS_PRODUCTION) return` 这个**字面写法**,
#   而实现已加严成 `if (remoteApiEnabled || IS_PRODUCTION) return`(多拦一层远端档)—— 判据过期。
#   它守的不变量(开发后门在生产构建里必须失效)**已被 SPEC-2 guard semantics 里的派生判据完全覆盖**:
#   那条枚举 config.ts 里所有 `_dev*` 后门,逐个要求函数体里有 IS_PRODUCTION 早退,
#   写法随便但一个都不许漏 —— 比这条字面哨兵严格更强(它对**新增的后门**是瞎的)。
#   红测证据:拆掉任一后门的守卫 / 新增一个没守的后门,派生判据都判红。
sentinel_present "SPEC-2 computeShare content typed" src/store/config-types.ts 'interface ComputeShareContent'
sentinel_present "SPEC-2 computeShare zhTitle seeded" src/mock/platform-config.ts 'zhTitle:'
sentinel_present "SPEC-2 computeShare zhGuide seeded" src/mock/platform-config.ts 'zhGuide:'
sentinel_present "SPEC-2 computeShare enTitle seeded" src/mock/platform-config.ts 'enTitle:'
sentinel_present "SPEC-2 computeShare enGuide seeded" src/mock/platform-config.ts 'enGuide:'
sentinel_present "SPEC-2 gpu tiers single source exists" src/lib/gpu-tiers.ts 'export const GPU_TIERS'
sentinel_present "SPEC-2 device factory accepts matched tier" src/store/device-types.ts 'options\.gpuTier \?\? matchGpuTier'
sentinel_present "SPEC-2 pc-gpu freezes when flag disabled" src/store/app.ts 'freezeComputeShareDevice'
sentinel_present "SPEC-2 slot cap counts hidden active pc-gpu" src/store/app.ts 'activeSlotCount = computed\(\(\) => devices\.value\.filter'
sentinel_present "SPEC-2 device page slot meter uses authoritative active count" src/pages/me/devices.vue 'app\.activeSlotCount \+ trialReserved\.value'
sentinel_present "SPEC-2 default feature flag is off" src/mock/platform-config.ts 'computeShareEnabled:\s*false'
sentinel_present "SPEC-2 checkout counts trial reserved slot" src/pages/store/checkout.vue 'activeSlotCount \+ reservedSlots\.value'
sentinel_present "SPEC-2 eligibility counts trial reserved slot" src/composables/use-device-eligibility.ts 'activeSlotCount \+ reservedSlots\.value'
sentinel_present "SPEC-2 trade-in choice counts trial reserved slot" src/components/tradein-sheets.vue 'activeSlotCount \+ reservedSlots\.value'
sentinel_present "SPEC-2 trade-in activation receives reserved slots" src/components/tradein-sheets.vue 'activateDevice\(newId, reservedSlots\.value\)'
sentinel_present "SPEC-2 order activation receives reserved slots" src/App.vue 'tickOrders\(trialReservesSlotNow\(\) \? 1 : 0\)'
sentinel_present "SPEC-2 order detail passes trial reserved slot" src/pages/store/order-detail.vue 'advanceOrder\(id\.value, reservedSlots\.value\)'
sentinel_present "SPEC-2 refresh passes trial reserved slot" src/store/refresh.ts 'tickOrders\(trialReservesSlotNow\(\) \? 1 : 0\)'
sentinel_present "SPEC-2 slot sheet counts trial reserved slot against server slot cap" src/components/slot-action-sheet.vue 'slotsUsed\.value >= app\.slotCap'
sentinel_present "SPEC-2 slot sheet activation receives reserved slot" src/components/slot-action-sheet.vue 'activateDevice\(d\.id, reservedSlots\.value\)'
sentinel_present "SPEC-2 replace candidate uses slot devices" src/store/tradein-sheet.ts 'useApp\(\)\.slotDevices'
sentinel_present "SPEC-2 purchased hardware helper exists" src/store/device-types.ts 'isPurchasedHardwareKind'
sentinel_present "SPEC-2 download URL defaults to empty" src/mock/platform-config.ts 'downloadUrl:\s*""'
spec2_gpu_tier_monotonic() {
  if "$NODE_BIN" -e '
    const fs=require("fs");
    const s=fs.readFileSync("src/lib/gpu-tiers.ts","utf8");
    const rows=[...s.matchAll(/id:\s*"(G[1-6])"[\s\S]*?tops:\s*(\d+)/g)].map(m=>({id:m[1],tops:+m[2]}));
    const order=["G1","G2","G3","G4","G5","G6"];
    if(rows.length!==6) throw new Error(`expected 6 tiers, got ${rows.length}`);
    const by=new Map(rows.map(r=>[r.id,r.tops]));
    for(let i=1;i<order.length;i++){ if(!(by.get(order[i])>by.get(order[i-1]))) throw new Error(`${order[i]} not > ${order[i-1]}`); }
  ' >"${VERIFY_LOG_PREFIX}-uni-spec2-gpu.log" 2>&1; then
    ok "SPEC-2 gpu-tier monotonic TOPS (G1<...<G6)"
  else
    bad "SPEC-2 gpu-tier monotonic TOPS"; sed 's/^/        /' "${VERIFY_LOG_PREFIX}-uni-spec2-gpu.log"
  fi
}
spec2_gpu_tier_monotonic
spec2_guard_semantics() {
  if "$NODE_BIN" -e '
    const fs=require("fs");
    const app=fs.readFileSync("src/store/app.ts","utf8");
    const deviceTypes=fs.readFileSync("src/store/device-types.ts","utf8");
    const gpu=fs.readFileSync("src/lib/gpu-tiers.ts","utf8");
    if(!/device\.kind === "pc-gpu" && !computeShareEnabled\.value/.test(app)) throw new Error("pc-gpu activation is not feature-gated");
    if(!/const IS_PRODUCTION = import\.meta\.env\.PROD/.test(fs.readFileSync("src/store/config.ts","utf8"))) throw new Error("dev config mutation lacks production guard constant");
    // 🔴 2026-08-13 重锚:原判据钉的是字面写法 `if (IS_PRODUCTION) return`,而实现已加严成
    //   `if (remoteApiEnabled || IS_PRODUCTION) return`(多拦一层远端档)—— 判据过期,不是回归。
    //   改成**派生**:枚举 config.ts 里所有 `_dev*` 开发后门,逐个要求其函数体开头有
    //   IS_PRODUCTION 早退。写法随便,但一个都不许漏 —— 新增一个没守的后门会自动判红,
    //   而写死函数名的旧判据对「新增的后门」是瞎的。
    const cfg = fs.readFileSync("src/store/config.ts","utf8");
    const devFns = [...cfg.matchAll(/function (_dev[A-Za-z0-9_]*)\s*\(/g)].map((m)=>m[1]);
    if(devFns.length < 3) throw new Error("config.ts 里只找到 "+devFns.length+" 个 _dev* 后门,不像完整实现 —— 判据失效");
    // 🔴 函数体按**大括号配平**抠,不用 indexOf("\n}") —— 这些函数嵌套在 store 里,
    //   结尾是缩进的 `  }`,按 "\n}" 找会一路截到很后面,把**邻居的**守卫也算进来,
    //   于是「拆掉某个后门的守卫」和「新增一个没守的后门」两种变异都不会红(实测过)。
    for(const fn of devFns){
      const at = cfg.indexOf("function "+fn+"(");
      const open = cfg.indexOf("{", at);
      let d=0, close=-1;
      for(let k=open;k<cfg.length;k++){ if(cfg[k]==="{")d++; else if(cfg[k]==="}"&&--d===0){close=k;break;} }
      if(close<0) throw new Error(fn+" 函数体大括号不配平 —— 判据失效");
      const body = cfg.slice(open, close);
      if(!/IS_PRODUCTION/.test(body)) throw new Error(fn+" 是开发后门却没有 IS_PRODUCTION 早退 —— 生产构建里它是活的");
    }
    if(!/const activeSlotCount = computed\(\(\) => devices\.value\.filter\(isActiveSlotDevice\)\.length\)/.test(app)) throw new Error("slot cap must count every hidden active physical device through the shared slot policy");
    const demoKindsMatch = deviceTypes.match(/const demoKinds:[\s\S]*?=\s*\[([^\]]*)\]/);
    if(!demoKindsMatch) throw new Error("default demoKinds seed missing");
    const demoKinds = [...demoKindsMatch[1].matchAll(/"([^"]+)"/g)].map((m)=>m[1]);
    if(demoKinds.includes("pc-gpu")) throw new Error("default demo seed must not include active pc-gpu");
    if(demoKinds.length !== 4) throw new Error(`default demo seed must leave one free slot for pc connect, got ${demoKinds.length} demo kinds`);
    if(/createDevice\("pc-gpu",\s*"pc-gpu-seed"/.test(app)) throw new Error("app store must not append an active pc-gpu seed");
    if(!/const slotDevices = computed\(\(\) =>[\s\S]*computeShareEnabled\.value[\s\S]*devices\.value\.filter\(\(d\) => d\.kind !== "pc-gpu"\)/.test(app)) throw new Error("slotDevices must hide pc-gpu while compute-share is disabled");
    if(!/app\.activeSlotCount \+ trialReserved\.value/.test(fs.readFileSync("src/pages/me/devices.vue","utf8"))) throw new Error("device page slot meter must use authoritative activeSlotCount");
    if(!/name:\s*"Shared computer"/.test(deviceTypes)) throw new Error("pc-gpu device name still uses tier label");
    if(/PURCHASED_HARDWARE_KINDS[\s\S]*"pc-gpu"/.test(deviceTypes)) throw new Error("pc-gpu must not be a purchased hardware kind");
    const frontText=fs.readFileSync("src/i18n/messages/zh.ts","utf8")+fs.readFileSync("src/i18n/messages/en.ts","utf8");
    if(/原型演示|Prototype path only|运营后台|内部开关|工程字段名|ENV_FILTERED|MANUAL_HOLD/.test(frontText)) throw new Error("front copy leaks internal or engineering language");
    const slotSheet=fs.readFileSync("src/components/slot-action-sheet.vue","utf8");
    const orderDetail=fs.readFileSync("src/pages/store/order-detail.vue","utf8");
    const refresh=fs.readFileSync("src/store/refresh.ts","utf8");
    if(/activateDevice\(d\.id\)/.test(slotSheet)) throw new Error("slot sheet activates without reserved slots");
    if(/advanceOrder\(id\.value\)/.test(orderDetail)) throw new Error("order detail advances without reserved slots");
    if(/tickOrders\(\)/.test(refresh)) throw new Error("refresh advances orders without reserved slots");
    const rows=[...gpu.matchAll(/id:\s*"(G[1-6])"[\s\S]*?keywords:\s*\[([^\]]+)\][\s\S]*?tops:\s*(\d+)/g)];
    const tierFor4070=rows.find(([,id,kw])=>id==="G4" && /rtx 4070/.test(kw));
    const fallbackG2=rows.find(([,id])=>id==="G2");
    if(!tierFor4070) throw new Error("RTX 4070 must map to G4");
    if(!fallbackG2) throw new Error("G2 fallback tier missing");
  ' >"${VERIFY_LOG_PREFIX}-uni-spec2-guard.log" 2>&1; then
    ok "SPEC-2 guard semantics (disabled gate/config tier/hardware naming)"
  else
    bad "SPEC-2 guard semantics"; sed 's/^/        /' "${VERIFY_LOG_PREFIX}-uni-spec2-guard.log"
  fi
}
spec2_guard_semantics
# ── SPEC-3 prototype homes withdrawn ──
spec3_prototype_homes_withdrawn() {
  if "$NODE_BIN" -e '
    const fs=require("fs");
    const pj=JSON.parse(fs.readFileSync("src/pages.json","utf8"));
    const paths=new Set((pj.pages||[]).map(p=>p.path));
    const removedRoutes=["pages/home-signed/home-signed","pages/home-h5/home-h5","pages/home-cloak/home-cloak"];
    for(const p of removedRoutes){ if(paths.has(p)) throw new Error(`removed route still registered: ${p}`); }
    const removedFiles=[
      "src/pages/home-signed/home-signed.vue",
      "src/pages/home-h5/home-h5.vue",
      "src/pages/home-cloak/home-cloak.vue",
      "src/components/home/prototype-home.vue",
    ];
    for(const file of removedFiles){
      if(fs.existsSync(file)) throw new Error(`removed prototype file still exists: ${file}`);
    }
    const chassis=fs.readFileSync("src/components/app-chassis.vue","utf8");
    if(/prototypeHome/.test(chassis)) throw new Error("prototypeHome prop branch should be removed");
    const types=fs.readFileSync("src/store/config-types.ts","utf8");
    if(/HomePrototype|homePrototypes/.test(types)) throw new Error("prototype home config types should be removed");
    const cfg=fs.readFileSync("src/mock/platform-config.ts","utf8");
    if(/homePrototypes|signedApp|h5Mobile|cloakApp/.test(cfg)) throw new Error("prototype home mock seed should be removed");
  ' >"${VERIFY_LOG_PREFIX}-uni-spec3-prototype-withdrawn.log" 2>&1; then
    ok "SPEC-3 prototype home routes removed"
  else
    bad "SPEC-3 prototype home withdrawal"; sed 's/^/        /' "${VERIFY_LOG_PREFIX}-uni-spec3-prototype-withdrawn.log"
  fi
}
spec3_prototype_homes_withdrawn
# ── SPEC-6 new entry-surface homes ──
spec6_entry_surface_homes_present() {
  if "$NODE_BIN" -e '
    const fs=require("fs");
    const pj=JSON.parse(fs.readFileSync("src/pages.json","utf8"));
    const paths=new Set((pj.pages||[]).map(p=>p.path));
    const requiredRoutes=[
      "pages/entry-surfaces/index",
      "pages/entry-surfaces/signed",
      "pages/entry-surfaces/h5",
      "pages/entry-surfaces/white",
    ];
    for(const p of requiredRoutes){ if(!paths.has(p)) throw new Error(`SPEC-6 route missing: ${p}`); }
    const requiredFiles=[
      "src/pages/entry-surfaces/index.vue",
      "src/pages/entry-surfaces/signed.vue",
      "src/pages/entry-surfaces/h5.vue",
      "src/pages/entry-surfaces/white.vue",
      "src/components/entry-surfaces/entry-surface-home.vue",
    ];
    for(const file of requiredFiles){ if(!fs.existsSync(file)) throw new Error(`SPEC-6 file missing: ${file}`); }
    const index=fs.readFileSync("src/pages/entry-surfaces/index.vue","utf8");
    const fullLinks=[
      "/pages/entry-surfaces/signed",
      "/pages/entry-surfaces/h5",
      "/pages/entry-surfaces/white?entry=white-app",
    ];
    for(const link of fullLinks){ if(!index.includes(link)) throw new Error(`SPEC-6 full clickable link missing: ${link}`); }
    if(/https?:\/\/localhost/.test(index)) throw new Error("SPEC-6 entry index must not hardcode a localhost origin");
    if(!/@(tap|click)="open\(item\.route\)"/.test(index)) throw new Error("SPEC-6 full links are not clickable rows");
    const signed=fs.readFileSync("src/pages/entry-surfaces/signed.vue","utf8");
    const h5=fs.readFileSync("src/pages/entry-surfaces/h5.vue","utf8");
    const white=fs.readFileSync("src/pages/entry-surfaces/white.vue","utf8");
    if(!/surface="signed"/.test(signed)) throw new Error("signed entry page does not render signed surface");
    if(!/surface="h5"/.test(h5)) throw new Error("h5 entry page does not render h5 surface");
    if(!/surface="white"/.test(white)) throw new Error("white entry page does not render white surface");
    // 三端入口文案 2026-07-28 迁进 i18n(entrySurface 命名空间)——语义 token 与
    // 泄漏守卫跟着文案走,否则组件里没文案了,这两道门会变成永真的空门。
    const nsSlice=(file)=>{
      const src=fs.readFileSync(file,"utf8");
      const m=src.match(/\n  entrySurface: \{[\s\S]*?\n  \},/);
      if(!m) throw new Error(`SPEC-6 i18n namespace entrySurface missing in ${file}`);
      return m[0];
    };
    const i18nCopy=["src/i18n/messages/en.ts","src/i18n/messages/zh.ts","src/i18n/messages/vi.ts"].map(nsSlice).join("\n");
    const body=fs.readFileSync("src/components/entry-surfaces/entry-surface-home.vue","utf8")+index+i18nCopy;
    for(const token of ["在线增强","基础托管","体检融合"]){ if(!body.includes(token)) throw new Error(`SPEC-6 surface semantic token missing: ${token}`); }
    if(/secondary:\s*\{\s*label:\s*"PC sharing path",\s*href:\s*"\/pages\/compute-share\/download"/.test(body)) throw new Error("H5 entry must not advertise a disabled-by-default PC download path as direct CTA");
    if(/ENV_FILTERED|MANUAL_HOLD|keyword\d+|computeShareEnabled|H5_BASE_FACTOR|home-signed|home-h5|home-cloak|原型演示|工程字段名/.test(body)) throw new Error("SPEC-6 entry UI leaks withdrawn or engineering copy");
  ' >"${VERIFY_LOG_PREFIX}-uni-spec6-entry-surfaces.log" 2>&1; then
    ok "SPEC-6 entry-surface homes present (3 independent routes + full links)"
  else
    bad "SPEC-6 entry-surface homes"; sed 's/^/        /' "${VERIFY_LOG_PREFIX}-uni-spec6-entry-surfaces.log"
  fi
}
spec6_entry_surface_homes_present
# 注册成功页的平台边界是编译条件,UA 伪造无法证明 App 分支。锁住 H5
# 提醒块、App 无提醒、底部继续入口和官网配置字段这四个不变量。
if "$NODE_BIN" -e '
  const fs=require("fs");
  const ts=require("typescript");
  const postcss=require("postcss");
  const selectorParser=require("postcss-selector-parser");
  const {initPreContext,preHtml,preJs}=require("@dcloudio/uni-cli-shared");
  const {parse}=require("@vue/compiler-sfc");
  const {baseParse}=require("@vue/compiler-dom");
  const successFile="src/pages/register/success.vue";
  const registerFile="src/pages/register/register.vue";
  const success=fs.readFileSync(successFile,"utf8");
  const register=fs.readFileSync(registerFile,"utf8");
  const config=fs.readFileSync("src/store/config-types.ts","utf8");
  function compile(source,file,platform){
    initPreContext(platform);
    return preJs(preHtml(source,file),file);
  }
  function inspect(source,file){
    const {descriptor,errors}=parse(source,{filename:file});
    if(errors.length) throw errors[0];
    const elements=[],templateExpressions=[];
    const template=baseParse(descriptor.template?.content||"");
    (function walk(node,ancestorHidden=false,ancestorClassNames=[],ancestorElements=[]){
      let hidden=ancestorHidden;
      let descendantClassNames=ancestorClassNames;
      let descendantElements=ancestorElements;
      if(node.type===1){
        const staticValue=(name)=>node.props.find((prop)=>prop.type===6&&prop.name===name)?.value?.content||"";
        const constantIf=node.props.find((prop)=>prop.type===7&&prop.name==="if")?.exp?.content?.trim();
        const style=staticValue("style").replace(/\s+/g,"").toLowerCase();
        const classNames=staticValue("class").split(/\s+/).filter(Boolean);
        const attributes=Object.fromEntries(node.props.filter((prop)=>prop.type===6).map((prop)=>[prop.name,prop.value?.content||""]));
        hidden=hidden||constantIf==="false"||node.props.some((prop)=>prop.type===6&&prop.name==="hidden")||/(display:none|visibility:hidden|opacity:0(?:;|$))/.test(style);
        node.__staticallyHidden=hidden;
        node.__ancestorClassNames=ancestorClassNames;
        node.__ancestorElements=ancestorElements;
        descendantClassNames=ancestorClassNames.concat(classNames);
        descendantElements=ancestorElements.concat({tag:String(node.tag||"").toLowerCase(),classNames,attributes});
        elements.push(node);
        for(const prop of node.props){ if(prop.type===7&&prop.exp?.content) templateExpressions.push(prop.exp.content); }
      }
      if(node.type===5&&node.content?.content) templateExpressions.push(node.content.content);
      for(const child of node.children||[]) walk(child,hidden,descendantClassNames,descendantElements);
    })(template,false,[],[]);
    const script=descriptor.scriptSetup?.content||descriptor.script?.content||"";
    const sourceFile=ts.createSourceFile(file,script,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
    const registrationLaunchUrls=[];
    function literalRoute(expression){
      if(ts.isStringLiteral(expression)) return expression.text;
      if(!ts.isCallExpression(expression)||!ts.isIdentifier(expression.expression)||expression.arguments.length) return undefined;
      const callee=sourceFile.statements.find((node)=>ts.isFunctionDeclaration(node)&&node.name?.text===expression.expression.text);
      const statements=callee?.body?.statements;
      // Resolve only an actual zero-argument helper with one literal return in
      // this platform output. Unused route strings cannot satisfy the check.
      if(callee?.parameters.length!==0||statements?.length!==1||!ts.isReturnStatement(statements[0])) return undefined;
      const result=statements[0].expression;
      return result&&ts.isStringLiteral(result)?result.text:undefined;
    }
    let hasOfficialIdentifier=false,hasWindowOpenCall=false;
    (function walk(node){
      if(ts.isIdentifier(node)&&node.text==="officialDownloadUrl") hasOfficialIdentifier=true;
      if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&ts.isIdentifier(node.expression.expression)&&node.expression.expression.text==="window"&&node.expression.name.text==="open") hasWindowOpenCall=true;
      ts.forEachChild(node,walk);
    })(sourceFile);
    const launchFunction=sourceFile.statements.find((node)=>ts.isFunctionDeclaration(node)&&node.name?.text==="launchRegistrationSuccess");
    if(launchFunction){
      (function collect(node){
        const isUniReLaunch=ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&ts.isIdentifier(node.expression.expression)&&node.expression.expression.text==="uni"&&node.expression.name.text==="reLaunch";
        const isNavReset=ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&node.expression.text==="navReset";
        if(isUniReLaunch||isNavReset){
          const options=node.arguments[0];
          if(options&&ts.isObjectLiteralExpression(options)){
            const url=options.properties.find((prop)=>ts.isPropertyAssignment(prop)&&((ts.isIdentifier(prop.name)&&prop.name.text==="url")||(ts.isStringLiteral(prop.name)&&prop.name.text==="url")));
            const destination=url&&literalRoute(url.initializer);
            if(destination) registrationLaunchUrls.push(destination);
          }
        }
        ts.forEachChild(node,collect);
      })(launchFunction);
    }
    const styles=descriptor.styles.map((style)=>style.content).join("\n");
    return {elements,templateExpressions,registrationLaunchUrls,hasOfficialIdentifier,hasWindowOpenCall,styles};
  }
  function staticAttr(element,name){
    return element?.props.find((prop)=>prop.type===6&&prop.name===name)?.value?.content||"";
  }
  function hasClass(element,name){
    return staticAttr(element,"class").split(/\s+/).includes(name);
  }
  function elementByClass(output,name){
    return output.elements.find((element)=>hasClass(element,name));
  }
  function appCssBlocker(styles,element){
    const elementClasses=staticAttr(element,"class").split(/\s+/).filter(Boolean);
    const elementAttributes=Object.fromEntries(element.props.filter((prop)=>prop.type===6).map((prop)=>[prop.name,prop.value?.content||""]));
    const elementChain=[...(element.__ancestorElements||[]),{tag:String(element.tag||"").toLowerCase(),classNames:elementClasses,attributes:elementAttributes}];
    let blocker="";
    function isPrintOnly(rule){
      for(let parent=rule.parent;parent;parent=parent.parent){
        if(parent.type!=="atrule"||parent.name.toLowerCase()!=="media") continue;
        const branches=parent.params.toLowerCase().split(",").map((branch)=>branch.trim()).filter(Boolean);
        if(branches.length&&branches.every((branch)=>/^(?:only\s+)?print(?:\s+and\b|$)/.test(branch))) return true;
      }
      return false;
    }
    function splitSelector(selector){
      const compounds=[[]],combinators=[];
      for(const node of selector.nodes||[]){
        if(node.type==="combinator"){
          combinators.push(node.value.trim()||" ");
          compounds.push([]);
        }else compounds[compounds.length-1].push(node);
      }
      return {compounds,combinators};
    }
    function selectorMatches(selector,elementIndex){
      const {compounds,combinators}=splitSelector(selector);
      function compoundMatches(nodes,index){
        const candidate=elementChain[index];
        if(!candidate) return false;
        for(const node of nodes){
          if(node.type==="class"&&!candidate.classNames.includes(node.value)) return false;
          if(node.type==="tag"&&node.value!=="*"&&candidate.tag!==node.value.toLowerCase()) return false;
          if(node.type==="id"&&candidate.attributes.id!==node.value) return false;
          if(node.type==="pseudo"){
            const name=node.value.toLowerCase();
            const alternatives=node.nodes||[];
            if((name===":is"||name===":where"||name===":matches")&&!alternatives.some((alternative)=>selectorMatchesAt(alternative,index))) return false;
            if(name===":not"&&alternatives.some((alternative)=>selectorMatchesAt(alternative,index))) return false;
          }
        }
        return true;
      }
      function selectorMatchesAt(candidateSelector,index){
        const parsed=splitSelector(candidateSelector);
        return matchFrom(parsed.compounds,parsed.combinators,parsed.compounds.length-1,index);
      }
      function matchFrom(compoundsToMatch,combinatorsToMatch,compoundIndex,elementIndex){
        if(elementIndex<0||!compoundMatches(compoundsToMatch[compoundIndex],elementIndex)) return false;
        if(compoundIndex===0) return true;
        const combinator=combinatorsToMatch[compoundIndex-1];
        if(combinator===">") return matchFrom(compoundsToMatch,combinatorsToMatch,compoundIndex-1,elementIndex-1);
        if(combinator===" "){
          for(let parentIndex=elementIndex-1;parentIndex>=0;parentIndex--){
            if(matchFrom(compoundsToMatch,combinatorsToMatch,compoundIndex-1,parentIndex)) return true;
          }
          return false;
        }
        return true;
      }
      return matchFrom(compounds,combinators,compounds.length-1,elementIndex);
    }
    function selectorCanReachChain(selectorText){
      let reaches=false;
      selectorParser((selectors)=>{
        selectors.each((selector)=>{
          for(let index=0;index<elementChain.length&&!reaches;index++) reaches=selectorMatches(selector,index);
        });
      }).processSync(selectorText);
      return reaches;
    }
    function isZeroOpacity(value){
      let normalized=value.toLowerCase().replace(/\s+/g,"");
      while(/^calc\([^()]+\)$/.test(normalized)) normalized=normalized.slice(5,-1);
      return /^(?:0+(?:\.0*)?|\.0+)(?:%)?$/.test(normalized);
    }
    postcss.parse(styles).walkRules((rule)=>{
      if(blocker||isPrintOnly(rule)||!selectorCanReachChain(rule.selector)) return;
      rule.walkDecls((declaration)=>{
        const property=declaration.prop.toLowerCase();
        const value=declaration.value.toLowerCase().trim();
        const blocks=(property==="display"&&value==="none")||(property==="visibility"&&value==="hidden")||(property==="pointer-events"&&value==="none")||(property==="opacity"&&isZeroOpacity(value));
        if(blocks) blocker=`${rule.selector} { ${property}: ${declaration.value} }`;
      });
    });
    return blocker;
  }
  function hasHandler(element,event,modifiers=[]){
    return !!element?.props.find((prop)=>prop.type===7&&prop.name==="on"&&prop.arg?.content===event&&prop.exp?.content==="continueWeb"&&modifiers.every((modifier)=>prop.modifiers.includes(modifier)));
  }
  const h5Success=inspect(compile(success,successFile,"h5"),successFile);
  const appSuccess=inspect(compile(success,successFile,"app-plus"),successFile);
  const h5Register=inspect(compile(register,registerFile,"h5"),registerFile);
  const appRegister=inspect(compile(register,registerFile,"app-plus"),registerFile);
  for(const token of ["class=\"rs-why\"","class=\"rs-h5-download\""]){
    const className=token.match(/rs-[a-z0-9-]+/)[0];
    if(!elementByClass(h5Success,className)) throw new Error(`H5 output lost real ${className} element`);
    if(elementByClass(appSuccess,className)) throw new Error(`App output retained real ${className} element`);
  }
  const appContinue=elementByClass(appSuccess,"rs-continue");
  if(!appContinue) throw new Error("App output lost the real continue CTA element");
  if(appContinue.__staticallyHidden) throw new Error("App continue CTA is statically unreachable or hidden");
  const appContinueCssBlocker=appCssBlocker(appSuccess.styles,appContinue);
  if(appContinueCssBlocker) throw new Error(`App continue CTA is blocked by platform CSS: ${appContinueCssBlocker}`);
  // 共享 NxButton 根节点自带 role=button、tabindex 和 Enter/Space 激活（03 §3.1），这里只认它的点击；手写按钮仍要静态写全。
  const sharedContinue=appContinue.tag==="NxButton";
  if(!sharedContinue&&(staticAttr(appContinue,"role")!=="button"||staticAttr(appContinue,"tabindex")!=="0")) throw new Error("App continue CTA lost button semantics");
  if(!hasHandler(appContinue,"click")||(!sharedContinue&&(!hasHandler(appContinue,"keydown",["enter","prevent"])||!hasHandler(appContinue,"keydown",["space","prevent"])))) throw new Error("App continue CTA lost click/Enter/Space.prevent handlers");
  if(appSuccess.hasOfficialIdentifier||appSuccess.hasWindowOpenCall) throw new Error("App output retained H5 download behavior");
  if(appSuccess.templateExpressions.some((expression)=>/doneWhyApp|doneOfficialDownload/.test(expression))) throw new Error("App output retained H5 reminder copy bindings");
  if(/doneComingSoon|APP 即将上线|APP launching soon/.test(success)) throw new Error("obsolete success-page coming-soon contract remains");
  if(!/appDownload:\s*\{[\s\S]*officialUrl:\s*string/.test(config)) throw new Error("official download URL is not typed in platform config");
  if(h5Register.registrationLaunchUrls[0]!=="/pages/register/success") throw new Error("H5 registration function lost the primary success reLaunch call");
  if(appRegister.registrationLaunchUrls.includes("/pages/register/success")) throw new Error("App registration function retained the H5 success reLaunch call");
  if(appRegister.registrationLaunchUrls[0]!=="/pages/onboarding/estimator") throw new Error("App registration function lost the primary onboarding reLaunch call");
  ' >"${VERIFY_LOG_PREFIX}-uni-register-success-platform.log" 2>&1; then
  ok "register success H5/App platform contract"
else
  bad "register success H5/App platform contract"; sed 's/^/        /' "${VERIFY_LOG_PREFIX}-uni-register-success-platform.log"
fi
# ── SPEC-4 account-cloud + multi-carrier session sentinels ──
sentinel_present "SPEC-4 account-cloud storage exists" src/store/account-cloud.ts 'nexgrid-account-cloud-v1'
sentinel_present "SPEC-4 app binds account snapshot" src/store/app.ts 'function bindAccount'
sentinel_present "SPEC-4 app persists account snapshot" src/store/app.ts 'function persistAccountSnapshot'
sentinel_present "SPEC-4 login uses canonical sign-in completion" src/pages/login/login.vue 'completeSignIn\('
sentinel_present "SPEC-4 canonical sign-in binds account before session claim" src/auth/complete-sign-in.ts 'app\.bindAccount\(options\.identity\)'
sentinel_present "SPEC-4 register binds canonical account before rewards" src/pages/register/register.vue 'app\.bindAccount\(createdIdentity\)'
sentinel_present "SPEC-4 entry surface supports white-app carrier" src/lib/entry-surface.ts '"white-app"'
sentinel_present "SPEC-4 session registry storage exists" src/store/session.ts 'nexgrid-account-sessions-v1'
sentinel_present "SPEC-4 security page uses live session registry" src/pages/me/security.vue 'session\.activeSessions'
# P2-8 存储作用域:创世持仓/V 等级按账号隔离,账号切换收口必须重绑(防跨账号继承复发)
sentinel_present "P2-8 account-scope helper rebinds genesis" src/lib/account-scope.ts 'useGenesis\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 account-scope helper rebinds v-rank" src/lib/account-scope.ts 'useVRank\(\)\.bindAccount\(accountKey\)'
# genesis/v-rank(引爆 P2-8 债的最初两个受害者)补 store 层哨兵,与其余 26 个对齐(28×2=56 条墙)
sentinel_present "P2-8 genesis store is account-scoped" src/store/genesis.ts 'writeAccountRow'
sentinel_present "P2-8 v-rank store is account-scoped" src/store/v-rank.ts 'writeAccountRow'
# P2-8 batch-1 钱类:订单/账单/质押/佣金按账号隔离(收口重绑 + store 用 writeAccountRow;摘任一行必红)
sentinel_present "P2-8 account-scope helper rebinds orders" src/lib/account-scope.ts 'useOrders\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 account-scope helper rebinds bills" src/lib/account-scope.ts 'useBills\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 account-scope helper rebinds staking" src/lib/account-scope.ts 'useStaking\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 account-scope helper rebinds commission" src/lib/account-scope.ts 'useCommission\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 orders store is account-scoped" src/store/orders.ts 'writeAccountRow|createAccountRowCommit'
sentinel_present "P2-8 bills store is account-scoped" src/store/bills.ts 'writeAccountRow'
sentinel_present "P2-8 staking store is account-scoped" src/store/staking.ts 'writeAccountRow'
sentinel_present "P2-8 commission store is account-scoped" src/store/commission.ts 'writeAccountRow'
# P2-8 batch-2 券/试用/兑换:券包/试用/swap/风控计数/绑卡/签到按账号隔离(摘任一行必红)
sentinel_present "P2-8 account-scope helper rebinds voucher" src/lib/account-scope.ts 'useVoucher\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 account-scope helper rebinds free-trial" src/lib/account-scope.ts 'useFreeTrial\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 account-scope helper rebinds exchange" src/lib/account-scope.ts 'useExchange\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 account-scope helper rebinds exchange-v3" src/lib/account-scope.ts 'useExchangeV3\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 account-scope helper rebinds cards" src/lib/account-scope.ts 'useCards\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 account-scope helper rebinds nex-faucet" src/lib/account-scope.ts 'useNexFaucet\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 voucher store is account-scoped" src/store/voucher.ts 'writeAccountRow|createAccountRowCommit'
sentinel_present "P2-8 free-trial store is account-scoped" src/store/free-trial.ts 'writeAccountRow'
sentinel_present "P2-8 exchange store is account-scoped" src/store/exchange.ts 'writeAccountRow'
sentinel_present "P2-8 exchange-v3 store is account-scoped" src/store/exchange-v3.ts 'writeAccountRow'
sentinel_present "P2-8 cards store is account-scoped" src/store/cards.ts 'writeAccountRow'
sentinel_present "P2-8 nex-faucet store is account-scoped" src/store/nex-faucet.ts 'writeAccountRow|createAccountRowCommit'
# 包 E:提现地址簿按账号隔离(设备级存储会让换号继承他人提现地址,RM01a 异常5)
sentinel_present "P2-8 account-scope helper rebinds payout-address" src/lib/account-scope.ts 'usePayoutAddress\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 payout-address store is account-scoped" src/store/payout-address.ts 'writeAccountRow'
# P2-8 batch-3 任务/成就/游戏化:任务/周任务/活动/里程碑/成就/目标/转盘/增益按账号隔离(摘任一行必红)
sentinel_present "P2-8 account-scope helper rebinds quest" src/lib/account-scope.ts 'useQuest\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 account-scope helper rebinds weekly-quest" src/lib/account-scope.ts 'useWeeklyQuest\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 account-scope helper rebinds event-quest" src/lib/account-scope.ts 'useEventQuest\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 account-scope helper rebinds milestones" src/lib/account-scope.ts 'useMilestones\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 account-scope helper rebinds achievements" src/lib/account-scope.ts 'useAchievements\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 account-scope helper rebinds goals" src/lib/account-scope.ts 'useGoals\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 account-scope helper rebinds lucky-spin" src/lib/account-scope.ts 'useLuckySpin\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 account-scope helper rebinds daily-powerup" src/lib/account-scope.ts 'useDailyPowerUp\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 quest store is account-scoped" src/store/quest.ts 'writeAccountRow'
sentinel_present "P2-8 event-quest store is account-scoped" src/store/event-quest.ts 'writeAccountRow'
sentinel_present "P2-8 milestones store is account-scoped" src/store/milestones.ts 'writeAccountRow'
sentinel_present "P2-8 achievements store is account-scoped" src/store/achievements.ts 'writeAccountRow'
sentinel_present "P2-8 goals store is account-scoped" src/store/goals.ts 'writeAccountRow'
sentinel_present "P2-8 lucky-spin store is account-scoped" src/store/lucky-spin.ts 'writeAccountRow|createAccountRowCommit'
sentinel_present "P2-8 daily-powerup store is account-scoped" src/store/daily-powerup.ts 'writeAccountRow|createAccountRowCommit'
# P2-8 batch-4 记录/账户:通知/凭证/购物车/资料/安全/奖励水位线按账号隔离(摘任一行必红);用户工单已退役
sentinel_present "P2-8 account-scope helper rebinds notifications" src/lib/account-scope.ts 'useNotifications\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 account-scope helper rebinds receipts" src/lib/account-scope.ts 'useReceipts\(\)\.bindAccount\(accountKey\)'
sentinel_absent "retired support tickets have no client store" 'useTickets|store/tickets'
# 🔴 2026-08-13 三条钉函数名的哨兵已退役,换成 account-scope-gate.mjs:
#   它们钉的是 `writeAccountRow` / `useConversations().reset()` 这类**具体写法**,
#   而实现换了更严的机制之后全红 —— tickets 改按「账号+运行会话」双维拼键、
#   weekly-quest 改服务端权威+版次围栏(本地不落盘)、conversations 从 reset 改 bindAccount。
#   新门改钉**不变量本身**:收口面从 account-scope.ts 的真实调用派生(不手写清单),
#   三个 store 必须在收口面里(bindAccount / reset 都算),收口面塌空即判红。
#   红测:摘掉 conversations → 红;把 bindAccount 全改名(收口面塌空)→ 红。(tickets 已随用户工单退役)
if "$NODE_BIN" scripts/account-scope-gate.mjs > "${VERIFY_LOG_PREFIX}-uniapp-account-scope.log" 2>&1; then
  ok "账号隔离门 — $(tail -1 "${VERIFY_LOG_PREFIX}-uniapp-account-scope.log")"
else
  bad "账号隔离门失败 — node scripts/account-scope-gate.mjs 看明细"
  grep -E "^  FAIL|^FAIL" "${VERIFY_LOG_PREFIX}-uniapp-account-scope.log" | head -6
fi
sentinel_present "P2-8 account-scope helper rebinds cart" src/lib/account-scope.ts 'useCart\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 account-scope helper rebinds profile" src/lib/account-scope.ts 'useProfile\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 account-scope helper rebinds security" src/lib/account-scope.ts 'useSecurity\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 account-scope helper rebinds rewards-seen" src/lib/account-scope.ts 'useRewardsSeen\(\)\.bindAccount\(accountKey\)'
sentinel_present "P2-8 notifications store is account-scoped" src/store/notifications.ts 'writeAccountRow'
sentinel_present "P2-8 receipts store is account-scoped" src/store/receipts.ts 'writeAccountRow'
sentinel_present "P2-8 cart store is account-scoped" src/store/cart.ts 'writeAccountRow'
sentinel_present "P2-8 profile store is account-scoped" src/store/profile.ts 'writeAccountRow'
sentinel_present "P2-8 security store is account-scoped" src/store/security.ts 'writeAccountRow'
sentinel_present "P2-8 rewards-seen store is account-scoped" src/store/rewards-seen.ts 'writeAccountRow'
# P2-8 batch-5 会话记录:会话中心非持久,换号收口点必须重绑重播种(防上一账号的客服对话被下一账号看到;audit 2026-07-16)
sentinel_present "P2-8 account-scope helper rebinds conversations" src/lib/account-scope.ts 'useConversations\(\)\.bindAccount\(accountKey\)'
# 客服会话闲置策略双端 parity(本仓侧 tripwire;admin 侧 canon-sentinel 逐键比 canon-numbers.json):
# 改这两个默认值必须三处同步(uniapp 常量 + admin m-tabs/data.ts + canon json),单独改本仓即红。
sentinel_present "support idle policy warn default pinned (1min · canon parity)" src/mock/conversations.ts 'SUPPORT_IDLE_WARN_MINS = 1'
sentinel_present "support idle policy close default pinned (5min · canon parity)" src/mock/conversations.ts 'SUPPORT_IDLE_CLOSE_MINS = 5'
spec4_account_session_semantics() {
  if "$NODE_BIN" -e '
    const fs=require("fs");
    const session=fs.readFileSync("src/store/session.ts","utf8");
    const app=fs.readFileSync("src/store/app.ts","utf8");
    const appVue=fs.readFileSync("src/App.vue","utf8");
    const login=fs.readFileSync("src/pages/login/login.vue","utf8");
    const register=fs.readFileSync("src/pages/register/register.vue","utf8");
    const signIn=fs.readFileSync("src/auth/complete-sign-in.ts","utf8");
    const entry=fs.readFileSync("src/lib/entry-surface.ts","utf8");
    const wallet=fs.readFileSync("src/components/me/wallet-overview.vue","utf8");
    const withdrawalTracking=fs.readFileSync("src/pages/me/wallet-withdraw-tracking.vue","utf8");
    if(/function writeActiveRecord|function readActiveRecord|const ACTIVE_KEY/.test(session)) throw new Error("legacy single active-session writer returned");
    if(/rec\.deviceId !== deviceId\.value[\s\S]*return "kicked"/.test(session)) throw new Error("different device login still kicks current session");
    if(!/readAccountSessionRecords/.test(session)) throw new Error("account session list is not exposed");
    if(!/function resumeOrClaim/.test(session)) throw new Error("startup session restore/revoke guard missing");
    if(!/\.resumeOrClaim\(key\)/.test(appVue)) throw new Error("app startup must resume existing session instead of blindly claiming a new one");
    if(!/restored\.status === "kicked"[\s\S]*(?:uni\.reLaunch|navReset)\(\{ url: "\/pages\/session\/kicked" \}\)/.test(appVue)) throw new Error("app startup must route restored revoked sessions to kicked page");
    if(/useSession\(\)\.claim\(key\)/.test(appVue)) throw new Error("app startup still blindly claims a new session");
    if(!/revokeAllOtherSessions/.test(session)) throw new Error("session revoke-all action missing");
    if(!/mergeAndWriteAccountSnapshotResult\(lastCloudSnapshot, snapshot\)/.test(app)) throw new Error("account snapshot is not merged through app store");
    if(!/adoptAccountSnapshot\(result\.snapshot\)/.test(app)) throw new Error("merged account snapshot is not adopted back into app state");
    if(!/accountKey,\s*accountBindingEpoch,\s*entrySurface,\s*accountCloudUpdatedAt/.test(app)) throw new Error("account cloud state is not returned to consumers");
    if(!/completeSignIn\(\{[\s\S]*identity/.test(login)) throw new Error("login does not use the canonical sign-in completion");
    if(!/auth\.signIn\(options\.identity, onboardingComplete\)[\s\S]*app\.bindAccount\(options\.identity\)[\s\S]*session\.(resumeOrClaim|claim)\(options\.identity\)/.test(signIn)) throw new Error("canonical sign-in must bind account before session claim");
    if(!/app\.bindAccount\(createdIdentity\)[\s\S]*rebindAccountScopedStores\(createdIdentity\)[\s\S]*commitRegistration\(createdIdentity/.test(register)) throw new Error("register must bind/rebind canonical account before rewards/session flow");
    if(!/app\.bindAccount\(key\);\s*[\r\n]+\s*rebindAccountScopedStores\(key\)/.test(appVue)) throw new Error("P2-8: app startup must rebind account-scoped stores (genesis/v-rank) right after bindAccount");
    if(!/app\.bindAccount\(options\.identity\);\s*[\r\n]+\s*rebindAccountScopedStores\(options\.identity\)/.test(signIn)) throw new Error("P2-8: canonical sign-in must rebind account-scoped stores right after bindAccount");
    if(!/app\.bindAccount\(createdIdentity\);\s*[\r\n]+\s*rebindAccountScopedStores\(createdIdentity\)/.test(register)) throw new Error("P2-8: register must rebind account-scoped stores right after bindAccount");
    if(/readEntryParam|entry ===/.test(entry)) throw new Error("retired carrier aliases restored");
    const messages=fs.readFileSync("src/i18n/messages/zh.ts","utf8")+fs.readFileSync("src/i18n/messages/en.ts","utf8");
    if(/同一时间只能有一台设备运行挖矿|only one device runs mining at a time/.test(messages)) throw new Error("old strong single-device copy leaked");
    const walletUi=wallet+withdrawalTracking;
    if(/replace\(\s*\/-\/g/.test(walletUi)) throw new Error("wallet status enum is still transformed into UI copy");
    if(/return "just now"|`\\$\\{m\\}m ago`|`\\$\\{h\\}h ago`|`\\$\\{Math\.floor\(h \/ 24\)\}d ago`/.test(walletUi)) throw new Error("wallet relative time still hardcodes English copy");
    if(/label="My bank cards"|USDT Balance|NEX Boost Active|cards bound|Reused at checkout/.test(wallet)) throw new Error("wallet page still has hardcoded English UI copy");
  ' >"${VERIFY_LOG_PREFIX}-uni-spec4-session.log" 2>&1; then
    ok "SPEC-4 account/session semantics (account cloud + multi-carrier)"
  else
    bad "SPEC-4 account/session semantics"; sed 's/^/        /' "${VERIFY_LOG_PREFIX}-uni-spec4-session.log"
  fi
}
spec4_account_session_semantics
# SFC block closure (PITFALLS P-025): a `<script>` block missing its `</script>`
# close tag compiles fine under vue-tsc/volar (lenient: script extends to EOF)
# but THROWS in vite:vue / uni's @vue/compiler-sfc → "Element is missing end tag"
# → page 500s at runtime. vue-tsc green ≠ compiler OK (cf. P-008). Every .vue
# that opens <script> MUST close it; same for <template>/<style>.
sfc_script_closed() {
  # 包 ar:原写法逐文件 spawn 两次 grep(~300 文件 → Windows 上 29s);判据不变,改成两次全量 grep + grep -L 差集(<1s)。
  local miss="" f
  for f in $(grep -rl --include='*.vue' '<script' src 2>/dev/null | xargs -r grep -L '</script>' 2>/dev/null); do miss="$miss$f\n"; done
  for f in $(grep -rl --include='*.vue' '<template' src 2>/dev/null | xargs -r grep -L '</template>' 2>/dev/null); do miss="$miss$f (template)\n"; done
  if [ -z "$miss" ]; then ok "every .vue closes its <script>/<template> (0 hits)";
  else bad "unclosed SFC block (missing </script> or </template>)"; printf "$miss" | sed 's/^/        /'; fi
}
sfc_script_closed
# Native <button> guard (PITFALLS P-036 / cookbook): uni's <button> ships heavy
# default chrome (border + min-height + ::after hairline + bg) so a raw <button>
# renders "样式不对". Use <view @click> + own styles. Migration-note comments
# ("<button>→<view @click>") carry the → arrow and are excluded.
no_native_button() {
  local hits
  hits=$(grep -rnE '<button[ >]' src 2>/dev/null | grep -v '→' | head -5)
  if [ -z "$hits" ]; then ok "no native <button> tag (use <view @click>) (0 hits)";
  else bad "native <button> tag (uni default chrome — use <view @click>)"; echo "$hits" | sed 's/^/        /'; fi
}
no_native_button
# @tap binding guard (PITFALLS P-059): uni H5 registers BOTH @tap and @click as
# click listeners → a dual-bound element fires its handler TWICE per tap/click
# (steppers +2, toggles open-then-close, navigateTo ×2 → stack corruption via
# the navTo fallback chain). uni's compiler maps @click → tap on mp targets, so
# single @click is correct on every platform. Only a LIVE binding is banned:
# comment bodies are blanked first (script //-line + /* */, template <!-- -->), so
# a migration note that QUOTES `@tap="x"` — behavior-analytics.ts JSDoc, earn.vue
# template note — is documentation, not a dual-bind. Blanking keeps the newlines
# so the reported line numbers stay true.
no_tap_binding() {
  local hits
  hits=$("$NODE_BIN" -e '
const fs=require("fs"),path=require("path");
const blank=(m)=>m.replace(/[^\n]/g,"");
const strip=(s)=>s.replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g,blank).replace(/^[ \t]*\/\/.*$/gm,"");
const re=/@tap(\.[a-z]+)*=/;
const hits=[];
(function walk(d){for(const f of fs.readdirSync(d)){const p=path.join(d,f);
if(fs.statSync(p).isDirectory())walk(p);else if(/\.(vue|ts|js)$/.test(f)){
strip(fs.readFileSync(p,"utf8")).split(/\r?\n/).forEach((ln,i)=>{
if(re.test(ln))hits.push(p.split(path.sep).join("/")+":"+(i+1)+":"+ln.trim())});}}})("src");
if(hits.length){console.log(hits.slice(0,5).join("\n"));process.exit(1)}' 2>&1)
  if [ -z "$hits" ]; then ok "no @tap binding (single @click correct on all targets, P-059) (0 hits)";
  else bad "@tap binding — H5 double-fires alongside click; use single @click (P-059)"; echo "$hits" | sed 's/^/        /'; fi
}
no_tap_binding
# Raw navigateBack guard (PITFALLS P-054): uni H5 navigateBack on a single-entry
# stack (cold-open/deep-link) returns SUCCESS as a no-op — fail never fires →
# dead back button. Use navBack(), or prove the complete PRD course-chain return.
raw_navigateback_scan() {
"$NODE_BIN" <<'NODE'
const fs = require("fs"), path = require("path"), ts = require("typescript");
const { parse } = require("@vue/compiler-sfc");
const printer = ts.createPrinter({ removeComments: true });
const print = (node, source) => printer.printNode(ts.EmitHint.Unspecified, node, source);
// ponytail: match one complete AST shape, not arbitrary control flow. Changed
// implementations must establish the same proof before receiving an exemption.
// This proves len >= 2, 1 <= delta <= len-1, no unrelated page crossed, and
// replacement on missing center, unreadable stack, thrown pop or failed pop.
const proof = ts.createSourceFile("proof.ts", `function proof() {
  try {
    const routes = getCurrentPages().map(page => page.route?.replace(/^\\//, ""));
    let center = routes.length - 2;
    while (center >= 0 && routes[center] === "pages/learn/course") center--;
    if (routes[routes.length - 1] === "pages/learn/course" && center >= 0 && routes[center] === "pages/learn/courses") {
      uni.navigateBack({ delta: routes.length - 1 - center, fail: () => { void navReplace("/pages/learn/courses"); } });
      return;
    }
  } catch {}
  void navReplace("/pages/learn/courses");
}`, ts.ScriptTarget.Latest, true);
if (proof.parseDiagnostics.length) throw new Error("invalid course-return proof");
const expected = print(proof.statements[0].body, proof);
const protectedNames = new Set(["uni", "getCurrentPages", "navReplace"]);
const hits = [];
let scanned = 0;
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.posix.join(dir, entry.name);
    if (entry.isDirectory()) { walk(file); continue; }
    if (file === "src/lib/route.ts") continue; // Existing shared helper boundary.
    const source = fs.readFileSync(file, "utf8"), allowed = new Set();
    const matches = [...source.matchAll(/\buni\s*\.\s*navigateBack\s*\(/g)];
    scanned++;
    if (matches.length && /\.(vue|[cm]?[jt]sx?)$/.test(file)) {
      let script = source;
      if (file.endsWith(".vue")) {
        const { descriptor, errors } = parse(source, { filename: file });
        if (errors.length) throw new Error(`${file}: ${errors[0]}`);
        script = "";
        let end = 0;
        const blocks = [descriptor.script, descriptor.scriptSetup].filter(Boolean)
          .sort((a, b) => a.loc.start.offset - b.loc.start.offset);
        for (const block of blocks) {
          script += source.slice(end, block.loc.start.offset).replace(/[^\r\n]/g, " ") + block.content;
          end = block.loc.start.offset + block.content.length;
        }
        script += source.slice(end).replace(/[^\r\n]/g, " ");
      }
      const ast = ts.createSourceFile(file, script, ts.ScriptTarget.Latest, true,
        /\.[jt]sx$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      if (ast.parseDiagnostics.length) {
        throw new Error(`${file}: ${ts.flattenDiagnosticMessageText(ast.parseDiagnostics[0].messageText, " ")}`);
      }
      const routeImport = ast.statements.filter(ts.isImportDeclaration)
        .filter(node => node.moduleSpecifier.text === "@/lib/route" && !node.importClause?.isTypeOnly)
        .flatMap(node => node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings)
          ? node.importClause.namedBindings.elements : [])
        .find(node => !node.isTypeOnly && node.name.text === "navReplace" && (node.propertyName || node.name).text === "navReplace");
      let shadowed = false;
      (function bindings(node) {
        const declaresName = ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isBindingElement(node)
          || ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) || ts.isEnumDeclaration(node)
          || ts.isImportSpecifier(node) || ts.isImportClause(node) || ts.isNamespaceImport(node);
        if (declaresName && protectedNames.has(node.name?.text) && node !== routeImport) shadowed = true;
        if (ts.isBinaryExpression(node)
          && node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment
          && node.operatorToken.kind <= ts.SyntaxKind.LastAssignment
          && ts.isIdentifier(node.left) && protectedNames.has(node.left.text)) shadowed = true;
        ts.forEachChild(node, bindings);
      })(ast);
      if (routeImport && !shadowed) for (const fn of ast.statements.filter(ts.isFunctionDeclaration)) {
        if (!fn.body || fn.parameters.length || fn.asteriskToken || print(fn.body, ast) !== expected) continue;
        // UniApp directives can remove guards even when the uncompiled AST matches.
        if (/#(?:ifdef|ifndef|endif)\b/.test(fn.body.getText(ast))) continue;
        (function calls(node) {
          if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
            && node.expression.expression.getText(ast) === "uni" && node.expression.name.text === "navigateBack") {
            allowed.add(node.expression.getStart(ast));
          }
          ts.forEachChild(node, calls);
        })(fn.body);
      }
    }
    for (const match of matches) {
      if (!allowed.has(match.index)) {
        const line = source.slice(0, match.index).split("\n").length;
        hits.push(`${file}:${line}: ${source.slice(match.index).split(/\r?\n/)[0].trim()}`);
      }
    }
  }
})("src");
if (!scanned) throw new Error("no source files scanned");
if (hits.length) { console.log(hits.slice(0, 5).join("\n")); process.exit(1); }
NODE
}
no_raw_navigateback() {
  local hits
  if hits=$(raw_navigateback_scan 2>&1); then ok "no unguarded raw uni.navigateBack (navBack or proven course-chain return, P-054)";
  else bad "raw uni.navigateBack — cold-open no-op or unproven stack return (P-054)"; echo "$hits" | sed 's/^/        /'; fi
}
no_raw_navigateback
# Week-boundary epoch-modulo guard (leadership-pool fix 2026-06-24): the JS epoch
# (1970-01-01) is a THURSDAY, so `now % ONE_WEEK == 0` lands on Thursday 00:00 UTC,
# not Monday. The v3 leadership-pool cycle runs Mon 00:00 → Sun 23:59 UTC (PRD
# §8.5.3). Any week-start MUST derive Monday via getUTCDay/Date.UTC — never
# `x % ONE_WEEK` (no legit use exists; it always mis-aligns to Thursday).
no_epoch_week_modulo() {
  local hits
  # exclude JSDoc/line-comment lines (` * …` / `// …`) — they may quote the
  # anti-pattern for documentation (as the leadership-pool warning does).
  hits=$(grep -rnE '%[[:space:]]*ONE_WEEK' src 2>/dev/null | grep -vE ':[0-9]+:[[:space:]]*(\*|//)' | head -5)
  if [ -z "$hits" ]; then ok "no epoch-modulo week boundary (% ONE_WEEK → Thu, not Mon) (0 hits)";
  else bad "epoch-modulo week boundary aligns to Thursday — use Monday-UTC helper (PRD §8.5.3)"; echo "$hits" | sed 's/^/        /'; fi
}
no_epoch_week_modulo
# Debit return-value guard (trial.vue 账单一致性 fix 2026-07-10): debitBalance/
# debitNex return false on insufficient/NaN/negative and DON'T charge. A bare
# statement `app.debitBalance(x);` discards that boolean → downstream still records
# a "purchased" bill / credits / spawns device with NO money moved (账本不一致).
# Every call MUST consume the return (const x=…;if(!x) / if(!app.debitX) /
# &&!app.debitNex / ?:+if). Row-start bare call ending `);` = the original bug form.
debit_return_checked() {
  local hits
  hits=$(grep -rnE '^[[:space:]]*app\.debit(Balance|Nex)\(.*\);[[:space:]]*$' src 2>/dev/null | head -5)
  if [ -z "$hits" ]; then ok "every app.debitBalance/debitNex consumes its return (no bare charge → 账本一致) (0 hits)";
  else bad "bare debitBalance/debitNex discards false return → bill recorded without charging (fix: const x=…;if(!x){toast;return})"; echo "$hits" | sed 's/^/        /'; fi
}
debit_return_checked

# ── FEAT-TRIAL02 去绑卡不回潮哨兵(2026-08-02 包F)──
# 哨兵A:绑卡时代源码指纹逐合取项清零(每项独立报告,防合并遮蔽;PASS 打样本量)。
# cardTokenId/extendedEndsAt 仅豁免 src/store/free-trial.ts —— 那是 spec 异常6
# 存量行迁移读取器(LegacyTrialRow),必须能读旧字段;其余任何文件出现即回潮。
trial02_source_fingerprints() {
  local files_n
  files_n=$(find src -type f \( -name "*.vue" -o -name "*.ts" \) | wc -l | tr -d ' ')
  local pat hits
  # 🔴 `redeem-early` 是 `redeemEarly` 的**路径拼法**,两条都要钉:2026-08-13 删掉那个方法时,
  #   src 里只剩过一处命中,而它是 `path: "/api/trial/redeem-early"` 这种代码字符串 —— 换个
  #   方法名重新引用同一条旧端点,只钉驼峰名的话一个字都抓不到(接口台账哨兵只扫注释行,
  #   代码字符串它同样看不见,这里是那块盲区的唯一覆盖面)。
  for pat in "startWithCard" "autoChargeAtEnd" "chargeFailRate" "scheduledChargeAt" "trialDisclose" "trialExtension" "trial=1" "redeemEarly" "redeem-early" "markChargeFailed"; do
    hits=$(grep -rnF "$pat" src --include="*.vue" --include="*.ts" 2>/dev/null | head -5)
    if [ -z "$hits" ]; then ok "TRIAL02 src fingerprint '$pat' = 0 (scanned $files_n files)";
    else bad "TRIAL02 card-era fingerprint '$pat' resurfaced in src"; echo "$hits" | sed 's/^/        /'; fi
  done
  # 🔴 2026-08-13:豁免从「一个文件」扩到「逐条配对的 名字→允许文件」,理由与原存量读取器同类 ——
  #   接口层解析服务端响应时**必须**能读旧字段名(线路兼容),否则服务端一发旧名就整份解析失败。
  #   trial-api.ts 的 `row.graceEndsAt ?? row.extendedEndsAt` 正是这种别名回落。
  #   🔴 精确到「名字 × 文件」而不是整文件放行 —— 整文件放行会让真的绑卡代码从这个口子回来。
  #
  # 🔴 2026-08-13(同日晚)撤销 redeemEarly 那条豁免 —— 方法已删,豁免随之作废。
  #   ① 那条豁免从没生效过:名字被加进本轮配对时**没从上面的全禁名单删掉**,于是同一次跑
  #      同时打出一条 FAIL(全禁名单)和一条 PASS(白名单),提交信息里「还原→全绿」读的是
  #      后者。加豁免那笔的红测因此是假的 —— 它验的是「弄坏会红」,没验「还原会绿」。
  #   ② 它也不该被豁免:`/api/trial/redeem-early` 是**卡时代**端点名,2026-08-02 无卡化
  #      (FEAT-TRIAL02)时已随根 PRD §9.11a.2 改名为 `/api/trial/convert`(两行公式逐字相同),
  #      签字规格里只有 convert、无 redeem 概念。全仓零调用、零消费点。
  #   判定与证据链见 docs/changes/2026-08-13-trial-early-buy-adjudication.md。
  for pair in "cardTokenId:src/store/free-trial.ts" "extendedEndsAt:src/store/free-trial.ts|src/api/trial-api.ts"; do
    pat=${pair%%:*}; allow=${pair#*:}
    hits=$(grep -rnF "$pat" src --include="*.vue" --include="*.ts" 2>/dev/null | grep -vE "^($allow):" | head -5)
    if [ -z "$hits" ]; then ok "TRIAL02 src fingerprint '$pat' = 0 outside allow-list [$allow] (scanned $files_n files)";
    else bad "TRIAL02 card-era fingerprint '$pat' resurfaced outside allow-list [$allow]"; echo "$hits" | sed 's/^/        /'; fi
  done
}

# ── 哨兵A':**文档面**的卡时代指纹(2026-08-14 补)────────────────────────
# why:上面 A 只扫 src。`docs/业务流程说明.md` §1 整节把「绑卡 → 到期自动扣款」写成当前
#   流程,足足 11 天没有任何门响 —— 因为它是文档。照那份文档实现,会实现出 FEAT-TRIAL02
#   明令禁止的产品。文档不参与编译,tsc / verify 的源码哨兵都天然看不见它。
#
# 判据不能是「文档里出现即红」—— 那会把**正确的**文档判红:讲清「这些动作已删除」、
#   列出门的禁用名单,都必须原样写出那些名字(本仓三份变更卡与重写后的 §1 都如此)。
# 所以:
#   · `docs/changes/**` 结构性豁免 —— 那里每份都是有日期的变更记录,按定义就是历史;
#   · 其余文档必须**要么零命中,要么在文件里显式写一行 STALE-TERMS-OK 标记 + 理由**。
#     标记是**有意为之且留了字**的动作,不会手滑加上;豁免文件数打进 PASS 行,不许静默增长。
# ⚠️ 已知残余风险:带了标记的文件仍可能自己烂掉。这道门挡的是「无声地把死流程写成活的」,
#   不是「所有文档永远正确」。别把它当成后者。
DOC_STALE_MARKER='STALE-TERMS-OK'
trial02_doc_fingerprints() {
  local docs_n marked_n pat hits bad_hits=0
  docs_n=$(find docs -name "*.md" -not -path "docs/changes/*" 2>/dev/null | wc -l | tr -d ' ')
  marked_n=$(grep -rlF "$DOC_STALE_MARKER" docs --include="*.md" 2>/dev/null \
    | grep -v "^docs/changes/" | wc -l | tr -d ' ')
  for pat in "startWithCard" "autoChargeAtEnd" "chargeFailRate" "scheduledChargeAt" \
             "trialDisclose" "trialExtension" "redeemEarly" "redeem-early" "markChargeFailed"; do
    # 命中文件 − changes/ − 自带标记的文件 = 真正该红的
    hits=$(grep -rlF "$pat" docs --include="*.md" 2>/dev/null \
      | grep -v "^docs/changes/" \
      | while read -r f; do grep -qF "$DOC_STALE_MARKER" "$f" || echo "$f"; done | head -5)
    if [ -n "$hits" ]; then
      bad "TRIAL02 卡时代动作名 '$pat' 出现在**没有 $DOC_STALE_MARKER 标记**的文档里 —— 要么这份文档过期了,要么补标记+理由"
      echo "$hits" | sed 's/^/        /'
      bad_hits=1
    fi
  done
  [ "$bad_hits" -eq 0 ] && ok "TRIAL02 doc fingerprints: 9 个动作名在无标记文档里 0 命中(扫 $docs_n 份非 changes 文档,其中 $marked_n 份带豁免标记)"
}
trial02_doc_fingerprints
trial02_source_fingerprints

# 哨兵B:i18n 三语自动扣款时代文案清零(en/zh/vi 同扫)。
trial02_i18n_legacy_copy() {
  local lines_n
  lines_n=$(cat src/i18n/messages/en.ts src/i18n/messages/zh.ts src/i18n/messages/vi.ts | wc -l | tr -d ' ')
  local pat hits
  for pat in "Auto-charge" "Auto-purchase" "自动扣款" "自动完成购买" "绑卡后开始试用" "Tự động thu tiền" "Tự động mua"; do
    hits=$(grep -rnF "$pat" src/i18n/messages 2>/dev/null | head -3)
    if [ -z "$hits" ]; then ok "TRIAL02 i18n legacy copy '$pat' = 0 (3 locales, $lines_n lines)";
    else bad "TRIAL02 auto-charge-era copy '$pat' resurfaced in i18n"; echo "$hits" | sed 's/^/        /'; fi
  done
}
trial02_i18n_legacy_copy

# 哨兵C:状态机不变量 —— free-trial.ts 必须声明 convert(),且全文件零钱/设备/账单
# API(spec ④:poll 的 grace→ended 只翻状态;转化侧效应只住 checkout,P-031 同向)。
trial02_machine_invariants() {
  local f="src/store/free-trial.ts"
  if grep -qE 'async[[:space:]]+function[[:space:]]+convert[[:space:]]*\(' "$f" 2>/dev/null; then ok "TRIAL02 free-trial.ts declares async convert() (1 hit)";
  else bad "TRIAL02 free-trial.ts lost convert() — conversion cannot close the machine"; fi
  local money
  money=$(grep -nE "debitBalance|addDevice|bills\.add|creditBalance|creditNex" "$f" 2>/dev/null | head -5)
  if [ -z "$money" ]; then ok "TRIAL02 free-trial.ts touches no money/device/bill APIs (0 hits)";
  else bad "TRIAL02 free-trial.ts gained money/device side effects — poll must flip state only (spec ④)"; echo "$money" | sed 's/^/        /'; fi
}
trial02_machine_invariants

# 哨兵D:试用设备保持领取锁价，其他设备走商城现价，同一笔转购绑定同一款的报价和版本。
trial02_price_parity() {
  local out
  if out=$("$NODE_BIN" scripts/selfcheck-trial-price-parity.mjs 2>&1); then
    ok "TRIAL02 trial quote identity and claim price: $out"
  else
    bad "TRIAL02 trial SKU quote or claim price drift"
    echo "$out" | sed 's/^/        /'
  fi
}
trial02_price_parity

# 🔴 封装门(2026-08-04 结构性反思产物,见 docs/changes/2026-08-04-structural-reflection.md):
# R1 抽了单一解析器却只扫「定义面」,R2 的 P0 就出在漏网的**消费者**(结算页混源扣款)。
# 同型跨两轮复发 → 根因是「必须经解析器」只是约定、没被机器强制。本门堵死新消费者
# 静默出现:消费者台账写在门脚本里(不在被查文件里,防同批编辑一起删),钱路径一律禁。
trial_encapsulation_gate() {
  local out
  if out=$("$NODE_BIN" scripts/selfcheck-trial-encapsulation.mjs 2>&1); then
    ok "$out"
  else
    bad "试用状态封装门:有未登记消费者或钱路径混源(见 scripts/selfcheck-trial-encapsulation.mjs)"
    echo "$out" | sed 's/^/        /'
  fi
}
trial_encapsulation_gate

# Local-component import guard (terminal-audit P1): Vue SFC component registration
# is LOCAL-scope only — a child .vue that uses <SectionHeader> in its template MUST
# import section-header.vue itself; the parent page's import does NOT cascade. A
# missing import → runtime "[Vue warn] Failed to resolve component: SectionHeader"
# and the header silently vanishes from the DOM (3 me/* cards regressed this way).
section_header_imported() {
  local hits=""
  local f
  for f in $(grep -rlE '<SectionHeader' src --include='*.vue' 2>/dev/null); do
    grep -qE 'import SectionHeader' "$f" || hits="${hits}${f}"$'\n'
  done
  if [ -z "$hits" ]; then ok "every .vue using <SectionHeader> imports it (no resolve-fail)";
  else bad "<SectionHeader> used without import (Vue resolve-fail, header vanishes):"; printf "%s" "$hits" | sed 's/^/        /'; fi
}
section_header_imported
# Chassis chrome completeness (PITFALLS P-037): the prototype's IOSFrame mounts a
# fixed set of ALWAYS-ON chrome — Header + TabBar + SupportBubble (客服浮标) +
# pull-to-refresh. Batch-0 chassis was simplified and silently dropped the bubble
# + pull-refresh; verify only caught what it was told to look at (cf. P-036). This
# sentinel enumerates the always-on chrome so it can't regress unnoticed.
chassis_chrome_complete() {
  local f="src/components/app-chassis.vue"
  local miss=""
  [ -f "$f" ] || { bad "chassis file missing ($f)"; return; }
  grep -q 'SupportBubble' "$f" || miss="${miss}SupportBubble(客服浮标) "
  grep -q 'nx-refresher' "$f" || miss="${miss}pull-to-refresh(touch) "
  grep -q 'nx-page-enter' "$f" || miss="${miss}page-entrance-anim "
  grep -q 'nx-tabbar-pill' "$f" || miss="${miss}floating-pill-tabbar "
  grep -q 'nx-header' "$f" || miss="${miss}brand-header "
  # frosted-glass chrome must NOT use <scroll-view> for content (P-039): its
  # separate compositing layer kills the fixed chrome's backdrop-filter frosting.
  grep -qE '<scroll-view[^>]*class="nx-content' "$f" && miss="${miss}scroll-view-breaks-frosting(use-overflow-view) "
  if [ -z "$miss" ]; then ok "chassis chrome complete (header + pill + 客服浮标 + pull-refresh + entrance, frosting-safe)";
  else bad "chassis chrome INCOMPLETE — missing: $miss"; fi
}
chassis_chrome_complete
# CSS foundation (PITFALLS P-038): the prototype's globals.css `font-family`
# chains reference --font-display / --font-jet-mono (next/font vars injected on
# :root by app/layout.tsx) and rely on Tailwind Preflight's global border-box.
# uni has NO layout.tsx and UnoCSS presetWind3 ships no preflight, so if these
# aren't redefined locally: (a) the undefined var() makes the WHOLE font-family
# declaration invalid → every text node falls back to Times New Roman serif;
# (b) content-box makes height/width+padding elements larger than the prototype.
# Plus the UI font must be bundled (src/styles/fonts.css declares Inter; design
# system DS-25). This sentinel guards all three so the foundation can't regress.
css_foundation() {
  local t="src/styles/tokens.css"
  local miss=""
  [ -f "$t" ] || { bad "tokens.css missing"; return; }
  grep -qE '^\s*--font-display:' "$t"  || miss="${miss}--font-display-undef(→TimesNewRoman) "
  grep -qE '^\s*--font-jet-mono:' "$t" || miss="${miss}--font-jet-mono-undef "
  grep -qE 'box-sizing:\s*border-box' "$t" || miss="${miss}no-border-box-reset "
  grep -q 'font-family: "Inter"' src/styles/fonts.css 2>/dev/null || miss="${miss}no-bundled-ui-font(fonts.css) "
  if [ -z "$miss" ]; then ok "css foundation (font vars defined + border-box reset + UI font bundled)";
  else bad "css foundation BROKEN — $miss"; fi
}
css_foundation
# Navigation route validity (PITFALLS P-046): every "/pages/..." route LITERAL in
# src must exist in pages.json — else uni's navigateTo({fail:()=>{}}) silently
# does nothing → "点击无跳转" (cf. team Genesis card used /pages/genesis instead of
# /pages/genesis/genesis). Dynamic prototype logical-path hrefs (/genesis,
# /me/wallet/exchange …) must route through src/lib/route.ts navTo(), not raw
# navigateTo, so they're mapped to real flattened uni routes.
nav_routes_valid() {
  local bad_routes
  if ! bad_routes=$("$NODE_BIN" -e '
    const fs=require("fs"), path=require("path");
    const pj=JSON.parse(fs.readFileSync("src/pages.json","utf8"));
    const valid=new Set((pj.pages||[]).map(p=>"/"+p.path));
    const refs=new Set();
    const files=[]; const walk=(dir)=>{for(const ent of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,ent.name);if(ent.isDirectory())walk(p);else if(/\.(?:ts|vue)$/.test(ent.name)&&!(/\.(?:test|spec)\.ts$/.test(ent.name)))files.push(p);}}; walk("src");
    const add=(route)=>{
      const staticPrefix=route.replace(/\$\{[\s\S]*$/,"");
      if(staticPrefix.startsWith("/pages/"))refs.add(staticPrefix.replace(/[?#].*$/,"").replace(/\/$/,""));
    };
    for(const file of files){
      const content=fs.readFileSync(file,"utf8");
      // Only navigation consumers and navigation-like template props are in scope. Imports such as
      // `@/pages/daily/daily-reward-view` are modules, not routes, and must never be classified as clicks.
      for(const m of content.matchAll(/\b(?:navTo|navPush|navReset|navigateTo|redirectTo|reLaunch|switchTab)\s*\(\s*["'"'"'`]([^"'"'"'`]+)["'"'"'`]/g)) add(m[1]);
      for(const m of content.matchAll(/\b(?:navigateTo|redirectTo|reLaunch|switchTab)\s*\(\s*\{[\s\S]{0,240}?\burl\s*:\s*["'"'"'`]([^"'"'"'`]+)["'"'"'`]/g)) add(m[1]);
      for(const m of content.matchAll(/\b(?:back|href)\s*=\s*["'"'"']([^"'"'"']+)["'"'"']/g)) add(m[1]);
    }
    const broken=[...refs].filter(r=>!valid.has(r)).sort();
    if(broken.length) process.stdout.write(broken.join(" "));
  '); then
    bad "nav route scanner failed"
  elif [ -n "$bad_routes" ]; then
    bad "INVALID nav routes (navigateTo silently fails): $bad_routes"
  else
    ok "nav routes valid (all /pages/ literals exist in pages.json)"
  fi
}
nav_routes_valid
# The retired AI assistant's old name "Stella" must never be user-visible
# (已决产品决策 / ALIGNMENT carve-out; the assistant itself was withdrawn).
# No user-VISIBLE "Stella" may leak. i18n message VALUES are the authoritative user-facing surface (all copy
# goes through t()), so guard quoted values containing "Stella" there (excluding
# the unrelated 'stellar*' hardware SKU).
no_userfacing_stella() {
  local hits
  hits=$(grep -rnE ':[[:space:]]*"[^"]*[Ss]tella[^"]*"' src/i18n/messages 2>/dev/null | grep -iv 'stellar' | head -8)
  if [ -z "$hits" ]; then ok "no user-facing 'Stella' (0 hits)";
  else bad "user-facing 'Stella' leaked"; echo "$hits" | sed 's/^/        /'; fi
}
no_userfacing_stella
# Brand rebrand guard (2026-07-22 → NexGrid): 旧品牌词不得回流用户可见/运行时层。
# 白名单:<旧词>-prototype/-uniapp/-admin 溯源引用(注释/路径级工程名)、static/img 旧图文件名。
# i18n messages/tokens.css 也在守备范围(sentinel_absent 的默认排除不适用),故独立实现。
# 旧词用拆词构造,防本文件自指命中(哨兵红测:见 docs/changes/2026-07-22-nexgrid-rebrand.plan.md 总回测)。
no_oldbrand_check() {
  local tok='Nexi'; tok="${tok}on"
  local hits
  # 白名单四类专有名词:①工程/仓库目录名(含后端仓 -backend 与运营台 -ops-console,
  # c37e642 起契约测试按仓路径取材)②skill 名(注释里引用规范来源合法)
  # ③静态图文件名 ④后端契约标识符(x-…-edge-country header 名由后端定,client 只能
  # 跟随;改名义务已记 HANDOFF)。除此之外的旧品牌词一律拦。
  # 🔴 不要为「注释引用 PRD 文件名」加白名单:`grep -viE` 是**整行**过滤,
  #    加 `PRD/…` 等于放行「任何提到 PRD 路径的行」,而品牌散文恰恰住在注释里 ——
  #    红测实证:那样改后 5 条真违规只抓得住 1 条(含用户可见 i18n 串与 DOM 文本)。
  #    需要引用带旧品牌前缀的 PRD 文件名时,注释里省略该前缀即可(见本文件 PAY-VN 段)。
  # 🔴 白名单按 token 抠掉,不整行放行(z1 R2 对抗审计 P1-12):`grep -viE` 是**整行**过滤,
  #    于是「一行里既有合法的后端仓路径、又有真的品牌泄漏」会被整行放走 ——
  #    例:const heroTitle = "Nexion";  // 契约来源:nexion-backend/...  ← 旧判据放行。
  #    改法:先把白名单形态从行里**删掉**,再看这一行还剩不剩旧词;剩了才算命中。
  if ! hits=$("$NODE_BIN" -e '
const fs=require("fs"),path=require("path");
const tok=process.argv[1];
// 🔴 线上契约标识符不算品牌残留(2026-08-13):`NEXION_USDT_WALLET` 是服务端下发的
//   paymentRail 枚举值(trial-api.ts:110 拿它**校验回包**),`__NEXION_TRUSTED_TASK_PROOF__`
//   是原生壳注入的全局键 —— 两个都是**对方定义的名字**,客户端单方面改拼写 = 契约当场对不上。
//   等后端改名再同步。判据只放这两个**具体标识符**,不放宽成「凡大写就算契约」。
// Product names are the one user-visible exception: NexionBox S1 and NexionBox
// Pro v2 are load-bearing catalog fixture names for the server product contract.
// Keep this exact (whole product name) rather than allowing the bare Nexion token;
// a normal brand string must still fail the rebrand gate.
const WHITELIST=new RegExp(`${tok}Box\\s+(?:S1|Pro\\s+v2)|${tok}-(prototype|uniapp|admin|backend|ops-console)|${tok}-(design|workflow|audit|spec|sprint|prd-sync|uniapp-port|admin-prd)|static/img/[^:\\\\s]*${tok}|x-${tok}-(?:edge-country|refresh-mode)|${tok}_USDT_WALLET|__${tok}_TRUSTED_TASK_PROOF__|${tok}_ACCEPTANCE_RUN_ID|${tok}_ADMIN_MFA_ENCRYPTION_KEY|${tok}_admin_token|${tok}-LEGAL-TERMS-CMS-v1|${tok}-local-dev|process\\.env\\.NX_(?:FULL|MARKET)_DATABASE\\s*\\|\\|\\s*"${tok}"`,"gi");
// Exact repository addresses and this discovery call are engineering identity.
// Strip only the permitted occurrence; display copy on the same line stays red.
const ENGINEERING_URLS = /https:\/\/github\.com\/agentabatiuo572-byte\/nexion-frontend-(?:uniapp|prototype)\.git(?=["\x27\x60\s]|$)/gi;
const ENGINEERING_DISCOVERY = /\bdiscover\(root,\s*"Nexion-H5"\)/g;
// Only these complete resolver declarations at column zero; keep any suffix for scanning.
const ENGINEERING_BACKEND_RESOLVER_IMPORT = /^const \{ resolveNexionBackendRoot \} = await import\(pathToFileURL\(path\.join\(adminRoot, "scripts\/lib\/nexion-workspace-paths\.mjs"\)\)\.href\);/;
const ENGINEERING_BACKEND_ROOT_CALL = /^const backendRoot = resolveNexionBackendRoot\(\{ adminRoot \}\);/;
const residual = (line) => line.replace(ENGINEERING_URLS, "").replace(ENGINEERING_DISCOVERY, "")
  .replace(ENGINEERING_BACKEND_RESOLVER_IMPORT, "").replace(ENGINEERING_BACKEND_ROOT_CALL, "")
  .replace(WHITELIST, "");
const hasOldBrand = (line) => new RegExp(tok,"i").test(residual(line));
const hits=[];
const walk=(d)=>{ let es=[]; try{es=fs.readdirSync(d,{withFileTypes:true})}catch{return}
  for(const e of es){const p=path.join(d,e.name);
    if(e.isDirectory())walk(p);
    else if(/\.(vue|ts|js|mjs|json|html|css|md)$/.test(e.name)){
      let txt=""; try{txt=fs.readFileSync(p,"utf8")}catch{continue}
      txt.split(/\r?\n/).forEach((ln,i)=>{
        if(hasOldBrand(ln)) hits.push(p.split(path.sep).join("/")+":"+(i+1)+":"+ln.trim().slice(0,120));
      });
    }}};
["src","scripts"].forEach(walk);
try{ const h=fs.readFileSync("index.html","utf8"); h.split(/\r?\n/).forEach((ln,i)=>{ if(hasOldBrand(ln)) hits.push("index.html:"+(i+1)+":"+ln.trim().slice(0,120)); }); }catch{}
console.log(hits.slice(0,8).join("\n"));
' "$tok" 2>&1); then
    bad "brand matcher failed"; echo "$hits" | sed 's/^/        /'; return 1
  fi
  if [ -z "$hits" ]; then ok "brand: no legacy '${tok}' outside whitelist (0 hits)";
  else bad "brand: legacy '${tok}' residual (rebrand=NexGrid, see docs/changes/2026-07-22-nexgrid-rebrand.md)"; echo "$hits" | sed 's/^/        /'; fi
}
no_oldbrand_check
# Pass A architecture (ALIGNMENT): chassis must keep the sub-page nav-row branch
# (sticky page-header registration) + the store + composable. Losing the nav row
# would silently revert converted sub-pages to scrolling in-page headers.
nav_header_arch() {
  local f="src/components/app-chassis.vue"
  local miss=""
  grep -q 'nx-navheader' "$f" || miss="${miss}chassis-nav-row "
  [ -f "src/store/page-header.ts" ] || miss="${miss}page-header-store "
  [ -f "src/composables/use-page-header.ts" ] || miss="${miss}use-page-header-composable "
  if [ -z "$miss" ]; then ok "page nav-header architecture present (chassis row + store + composable)";
  else bad "page nav-header architecture INCOMPLETE — $miss"; fi
}
nav_header_arch
# Converted sub-pages (those calling useSetPageHeader) must NOT also carry an
# in-page back row (back-chevron glyph 'm15 18-6-6') → that doubles the header;
# nor a page-level position:fixed (escapes the overflow:hidden bezel — the old
# detail.vue bug; bottom CTAs go via useStickyCTA → the chassis <StickyCtaBar>).
converted_pages_clean() {
  local hits=""
  local f
  while IFS= read -r f; do
    if grep -q 'useSetPageHeader' "$f"; then
      grep -q 'm15 18-6-6' "$f" && hits="${hits}${f}: in-page back glyph (double header)\n"
      grep -qE 'position:[[:space:]]*("fixed"|fixed;)' "$f" && hits="${hits}${f}: page-level fixed positioning (use useStickyCTA)\n"
    fi
  done < <(find src/pages -name '*.vue')
  if [ -z "$hits" ]; then ok "converted nav-header pages clean (no double header / no page-level fixed) (0 hits)";
  else bad "converted page issue"; printf "$hits" | sed 's/^/        /'; fi
}
converted_pages_clean
# SubPageHeader (used by ~55 sub-pages) must stay STICKY (position:sticky) so the
# header pins on scroll + frosts content (prototype-faithful). Regressing it to a
# scrolling in-content row silently breaks 吸顶/磨砂 across the whole app. (uni H5:
# a component store-registrar can't re-assert on back-nav — onShow/onActivated
# aren't delivered to child components — so sticky in-content is the mechanism.)
subpage_header_sticky() {
  local f="src/components/sub-page-header.vue"
  [ -f "$f" ] || { bad "sub-page-header.vue missing"; return; }
  if grep -qE 'position:\s*sticky' "$f"; then ok "SubPageHeader sticky (pins + frosts on scroll)";
  else bad "SubPageHeader not sticky (吸顶/磨砂 broken for ~55 pages)"; fi
  # .spv margin is the SINGLE SOURCE of the nav→content 12px breathing for ~55
  # SubPageHeader pages. If it's removed, every sub-page's header jams against
  # content (the "太紧" regression).
  if grep -qE 'margin:\s*0 0 12px' "$f"; then ok "SubPageHeader nav→content 12px gap (single-source breathing)";
  else bad "SubPageHeader lost its 12px bottom margin (~55 pages jam header against content)"; fi
}
subpage_header_sticky
# Genesis current-policy anti-regression: checkout re-verifies the server projection,
# and the 5174 offline mirror keeps the same maxPerUser guard in both growth paths.
gen_gate_l3=$(grep -c "gate.value.eligible" src/components/genesis/purchase-sheet.vue 2>/dev/null || echo 0)
gen_gate_l4=$(grep -c "GENESIS_ELIGIBILITY_POLICY.maxPerUser" src/store/genesis.ts 2>/dev/null || echo 0)
gen_gate_sec=$(grep -c "gatesSecondary" src/pages/genesis/marketplace.vue 2>/dev/null || echo 0)
if [ "$gen_gate_l3" -ge 1 ] && [ "$gen_gate_l4" -ge 2 ] && [ "$gen_gate_sec" -ge 1 ]; then
  ok "genesis current policy wired (server projection re-verify + offline cap guard ×$gen_gate_l4 + secondary gate)"
else
  bad "genesis eligibility gate missing (L3=$gen_gate_l3 need >=1, L4=$gen_gate_l4 need >=2, sec=$gen_gate_sec need >=1)"
fi
# Device daily-yield single-source parity (2026-06-18 drift incident): the same
# per-SKU USDT+NEX daily yield is hand-duplicated across FOUR sources with nothing
# deriving one from another — device-types.ts (DEVICE_SPECS → what the user is
# DELIVERED), products.ts (PRODUCTS → what the store card/detail ADVERTISES), the
# i18n VsPhoneHero sublines (phone + S1) and trial-config.ts (shadowDaily* → what
# the free trial advertises, must equal its trialProductId baseline). They
# silently drifted (phone 2≠10, Cloud 1≠3, Pro v2 14.5/100≠14/90) → advertised ≠
# delivered, a trust bug NONE of the sentinels above caught. This asserts the four
# agree; authoritative values = PRD §7.1/§13.3.
device_yield_parity() {
  if "$NODE_BIN" scripts/check-device-yield-parity.mjs >"${VERIFY_LOG_PREFIX}-uni-yield-parity.log" 2>&1; then
    ok "$(cat "${VERIFY_LOG_PREFIX}-uni-yield-parity.log")"
  else
    bad "device-yield parity (advertised ≠ delivered drift)"; sed 's/^/        /' "${VERIFY_LOG_PREFIX}-uni-yield-parity.log"
  fi
}
device_yield_parity
# 单源锚哨兵 (2026-07-24 platform-stats-single-anchor): every platform-level
# money/fleet display figure derives from src/lib/platform-stats.ts. Four
# mutually-exclusive daily-flow anchors coexisted before ($1.24M/day home card,
# +$215/sec ⇒ $18.6M/day, ref $1.2M/month ⇒ $40k/day, store seed ⇒ $17.2M/day);
# this pins the class shut: legacy literals dead, anchor confined to the lib,
# consumers must import (derive-not-cache), 28,432 keeps exactly ONE role.
platform_stats_anchor() {
  local fails=0 stray n pat
  # (1) legacy mutually-exclusive anchor literals must stay dead in src/
  for pat in '1247893' '1,247,893' '1_247_893' '\$1\.24M' '\+\$215/sec' 'paidToday' 'todayIncrement' 'networkPhones' 'networkHubs' 'paidToCreators' 'leaderboardHint' '(^|[^0-9])8,432' 'jobs/s' '\bq3(Label|Suffix|ReportTitle)' 'Q3_FINANCIALS'; do
    if grep -rqEI "$pat" src 2>/dev/null; then
      bad "platform-anchor: legacy literal /$pat/ resurfaced in src/"; fails=1
    fi
  done
  # (2) anchor literals (682,368 rate & 127,438,905 cumulative seed) only in the lib
  stray=$(grep -rlEI '682368|682,368|682_368|127_438_905|127,438,905|127438905' src 2>/dev/null | grep -v 'lib/platform-stats.ts' || true)
  if [ -n "$stray" ]; then bad "platform-anchor: anchor literal outside lib/platform-stats.ts: $stray"; fails=1; fi
  # (3) 28,432 role-collision guard: allowed ONLY in the lib (fleet anchor)
  stray=$(grep -rlEI '28,432|28432|28_432' src 2>/dev/null | grep -v 'lib/platform-stats\.ts' || true)
  if [ -n "$stray" ]; then bad "platform-anchor: 28,432 outside the anchor lib (role collision): $stray"; fails=1; fi
  # (3b) 🔴 FEAT-HOME02:首页脉搏卡的「今日支付」格与条头每秒支付流已按规格删除,
  #      原判据「network-pulse-card.vue 必须消费 DAILY_PAYOUT_USD」随之不成立。
  #      规格明写「需同步调整判据**而非放宽哨兵**(防判据失效变空门)」,故改成两条:
  #        ① 锚本身仍在,且 PAYOUT_PER_SEC_USD 仍**从它派生**(链没断,别的页面还在用);
  #        ② 首页脉搏卡**不得**再出现任何平台支付规模数字(删了就不许回来)。
  #      少了 ① 就等于允许有人把锚删掉;少了 ② 就等于允许把那格悄悄加回去。
  if ! grep -qE 'DAILY_PAYOUT_USD *= *FLEET_DEVICES \* FLEET_AVG_DAILY_USD' src/lib/platform-stats.ts 2>/dev/null; then
    bad "platform-anchor: 日支付锚定义不见了(其它页面仍从它派生,不可删)"; fails=1
  fi
  if ! grep -qE 'PAYOUT_PER_SEC_USD *= *DAILY_PAYOUT_USD */ *86_?400' src/lib/platform-stats.ts 2>/dev/null; then
    bad "platform-anchor: 每秒支付流不再从日支付锚派生(派生链断 = 又成两个数)"; fails=1
  fi
  if grep -qE 'DAILY_PAYOUT_USD|MONTHLY_PAYOUT_USD|PAYOUT_PER_SEC_USD|networkPaidToday' src/components/home/network-pulse-card.vue 2>/dev/null; then
    bad "platform-anchor: 首页脉搏卡又出现平台支付规模(FEAT-HOME02 已删,不得回归)"; fails=1
  fi
  # (4) consumers wired to the single source: import present AND anchor symbol consumed
  #     (import-only would let a hardcoded near-value ride under a green light)
  # (4-注)2026-08-06 主人拍板(包 G P2#3 选 a):on-grid 页脚「配置坏回 PAYOUT_PER_SEC_USD
  #        种子锚」退役,改与脉搏卡同判据占位降级 → 该消费对从台账移除(消费关系合法消亡,
  #        非哨兵放宽);常量本身仍由上方 ① 派生链哨兵钉着,payoutPerSecUsdOf 消费对保留。
  # (4-注2)z1 判决 A(2026-08-10):c37e642 把 joiners/fleet 展示从「编译期常量兜底」改成
  #   「配置派生 + publicStatsHealth 门控 + '—' 占位」,MONTHLY_NEW_JOINERS / FLEET_DEVICES
  #   两个消费对合法消亡(符号已从 import 整条移除,非死 import);消费对改钉 health 门控
  #   接线,坏配置回落到编译期像真数据的旧路径若复活,这两条计数会先红。
  # (4-注3)2026-09-20 zentao #59:ref/code.vue 的两对消费(`publicStatsHealth` /
  #   `monthlyPayoutUsdOf`)是**合法消亡**,不是被摘:该页的「已付 / 本月新增」原先由
  #   运营配置的 fleetDevices × 公布档位、配置基数 × 配置增速派生 —— 那正是本缺陷要消除的
  #   「把人工配置当实测财务事实发布」。现在这两格改读服务端可核验聚合 `verifiedStats`,
  #   没有聚合时显示 '—'。判据随之下移而不是放宽:该页不得再出现配置派生财务量,
  #   且必须消费 verifiedStats(见下方 4c)。
  for pair in \
    'src/store/app.ts|publicStatsHealth'; do
    f="${pair%%|*}"; sym="${pair##*|}"
    # 🔴 计数剥注释(R2 P2:注释里提符号两次就能给死代码放行);s|…|| 形护 :// 协议串
    if ! grep -q 'from "@/lib/platform-stats"' "$f" 2>/dev/null; then bad "platform-anchor: $f missing platform-stats import"; fails=1; fi
    if [ "$(sed -E 's|(^\|[^:])//.*$|\1|' "$f" 2>/dev/null | grep -c "$sym")" -lt 2 ]; then bad "platform-anchor: $f imports but never consumes $sym"; fails=1; fi
  done
  # 2026-10-30：On Grid 展示在线数读 H9，/sec 读已发布 paidCents 相邻秒差；客户仍读 Java Home。
  # 分别钉 H9 数据源与重读入口，并禁止回退真实业务指标。
  if ! grep -Fq 'cfg.config.networkPulse?.onlineDevices' src/components/home/on-grid-section.vue \
    || ! grep -Fq 'cfg.load()' src/components/home/on-grid-section.vue \
    || ! grep -Fq '"/api/config/home-display"' src/components/home/on-grid-section.vue \
    || ! grep -Fq 'displayValue.value?.paidPerSec' src/components/home/on-grid-section.vue \
    || ! grep -Fq 'player.refresh()' src/components/home/on-grid-section.vue \
    || grep -Eq 'onGrid\.(activeDevices|perSecUsdt)|app\.refreshHomeTruth\(' src/components/home/on-grid-section.vue; then
    bad "platform-anchor: on-grid H9 展示源/独立重读入口缺失，或回退真实业务指标"; fails=1
  fi
  # 🔴 R2 C5 定案:累计支付是时间积分,禁配置派生版(调低舰队=历史回退)。
  #   这里不能再把字段名本身当成违规:服务端 publicStats 新投影可以合法携带
  #   `paidCumulativeNowOf`,而客户端只读该投影并不产生历史回退。只拦两种真正的
  #   本地派生:platform-stats.ts 自己定义同名计算器,或任意调用把 cfg/config/
  #   publicStats 当作该计算器输入。这样 server projection 过门,本地配置公式仍红。
  if grep -qE '(^|[[:space:]])(function|const)[[:space:]]+paidCumulativeNowOf[[:space:]]*[=(]' src/lib/platform-stats.ts 2>/dev/null; then
    bad "platform-anchor: platform-stats.ts 不得定义 paidCumulativeNowOf —— 累计支付只能由服务端投影"; fails=1
  fi
  if find src -type f \( -name '*.ts' -o -name '*.vue' \) -exec sed -E 's|(^|[^:])//.*$|\1|' {} + 2>/dev/null \
      | grep -qE 'paidCumulativeNowOf[[:space:]]*\([^)]*(cfg|config|publicStats)'; then
    bad "platform-anchor: paidCumulativeNowOf 不得从本地 cfg/config/publicStats 派生"; fails=1
  fi
  # R3 P2:fail-open 补 witness —— 管道故障/空扫描时禁令会静默绿;扫描数必须够量才算判过
  _pcno_scanned=$(find src -type f \( -name '*.ts' -o -name '*.vue' \) 2>/dev/null | wc -l)
  if [ "${_pcno_scanned:-0}" -lt 50 ]; then bad "platform-anchor: 禁令哨兵扫描面异常($_pcno_scanned 文件)——判据失效不许静默过"; fails=1; fi
  # (4b) z1 判决 A · 判据反转(2026-08-10):819a6da 把 publicStats 种子移出 mock,
  #      c37e642 把 compat 默认清零并声明「Deliberately invalid sentinel …
  #      Never replace it with plausible data」—— H9 在服务端投影到达前必须保持不可用。
  #      新不变量:compat 的 publicStats 默认块不得出现任何非零可信值(空表也不得填充);
  #      块提取失败同样红(判据失效不许静默过)。
  # 🔴 白名单式判据(z1 R2 独立审计:原「禁 [1-9]」是黑名单,被 `fleetDevices: PLAUSIBLE_FLEET`
  #    具名常量 / `0.4` 小数 / `0xC350` 十六进制整族绕过)。改成:块内每个字段值只许是
  #    0 / -1 / [] 三种形态,其余一律红。awk 只取**第一个**块(sed 的 /a/,/b/ 会在第二次
  #    出现处重开区间一路吃到文件尾,实测抓到半个文件 —— 那才是判据真正的失效面)。
  compat_ps=$(awk '/RUNTIME_PUBLIC_STATS_DEFAULT/{f=1} f{print} f&&/^};/{exit}' src/lib/platform-config-compat.ts | sed 's|//.*||' | tr -d '\r')
  if [ -z "$compat_ps" ]; then
    bad "platform-anchor: compat publicStats 默认块提取失败(判据失效必红)"; fails=1
  else
    compat_bad=$(echo "$compat_ps" | grep -E '^\s+\w+:' | grep -vE '^\s+\w+: *(0|-1|null|\[\]),?\s*$' || true)
    if [ -n "$compat_bad" ]; then
      bad "platform-anchor: compat publicStats 默认字段值只许 0 / -1 / null / [](H9 必须保持 invalid sentinel),越界项:"
      echo "$compat_bad" | sed 's/^/        /'; fails=1
    fi
  fi
  # joiners/fleet 的健康门控接线(z1):坏配置必须落 '—' 占位,不许渲染像真数字。
  # (4c)2026-09-20 zentao #59 起,ref/code.vue 的对外财务事实改读服务端可核验聚合:
  #   · 必须消费 verifiedStats(否则又回到配置派生);
  #   · 不得再出现 monthlyPayoutUsdOf / registeredUsersBase×增速 这类配置派生财务量
  #     (它们是把人工配置当实测发布,正是本缺陷);
  #   · 没有聚合时必须落 '—' 占位。
  #   判据比旧版更严:旧版只要求「走 membersOk 门控」,而配置值本身合规也能过门。
  _codevue=$(sed -E 's|(^\|[^:])//.*$|\1|' src/pages/ref/code.vue 2>/dev/null)
  if echo "$_codevue" | grep -qE 'monthlyPayoutUsdOf|registeredUsersMonthlyGrowthPct'; then
    bad "platform-anchor: code.vue 又用配置派生对外财务量(已付/新增不得由公布口径推出)"; fails=1
  fi
  # (5) monthly-joiners value mirrored: exactly one 41,286 per locale (poster)
  for lf in src/i18n/messages/en.ts src/i18n/messages/zh.ts src/i18n/messages/vi.ts; do
    if [ "$(grep -cF '41,286' "$lf" 2>/dev/null)" -ne 1 ]; then bad "platform-anchor: $lf joiners 41,286 count != 1"; fails=1; fi
  done
  # 【(6) z1 判决 C · 显式退役】trust Q2 字面量镜像(27,150 / $47.0M ↔ admin i-tabs data.ts)
  # 删除:c37e642 把 trust 页 Q2 财务组整删(QTR_FINANCIALS=[] + 模板段 v-if=false),披露改
  # trustSectionApi 按地区服务端下发;admin 活跃仓(admin-ops)同字段亦已服务端化、无字面量
  # 可镜。编译期 Q2 镜像的主语两侧同时灭失;对照面若回流字面量,由 (1) legacy-literal 禁令
  # 与服务端契约层守。守住「删了不许悄悄回来」:trust.vue 不得再出现本地 Q2 财务字面量。
  # 🔴 禁的是「本地财务数据」这个类,不是那两个旧字符串(z1 R2 对抗审计 P1-11:
  #    留着空的 QTR_FINANCIALS、另起一组 Q4_FINANCIALS 就能整族绕过)。判据两条:
  #    ① 两个旧字面量不得回流;② trust.vue 里不得出现**任何**带内容的 *FINANCIALS 数组。
  for v in '27,150' '\$47\.0M'; do
    if grep -qE "$v" src/pages/trust/trust.vue 2>/dev/null; then
      bad "platform-anchor: trust.vue 本地 Q2 财务字面量回流 /$v/(披露已服务端化,不得回退)"; fails=1
    fi
  done
  fin_arrays=$(sed 's|//.*||' src/pages/trust/trust.vue 2>/dev/null | grep -nE '\w*FINANCIALS\w*[^=]*=\s*\[[^]]' | head -3)
  if [ -n "$fin_arrays" ]; then
    bad "platform-anchor: trust.vue 出现带内容的本地财务数组(披露一律服务端下发,禁另起一组绕过旧字面量禁令)"
    echo "$fin_arrays" | sed 's/^/        /'; fails=1
  fi
  if grep -qE 'QTR_FINANCIALS|\w*FINANCIALS\w*' src/pages/trust/trust.vue 2>/dev/null; then
    bad "platform-anchor: trust.vue 仍保留本地财务数组载体(披露必须只读服务端 trustSectionApi)"; fails=1
  fi
  if ! grep -qE 'usePublishedTrust' src/pages/trust/trust.vue 2>/dev/null \
    || ! grep -qE 'trustSectionApi\.current\(\)' src/composables/use-published-trust.ts 2>/dev/null; then
    bad "platform-anchor: trust 页未通过 usePublishedTrust 单源消费 trustSectionApi.current()"; fails=1
  fi
  if [ "$fails" -eq 0 ]; then ok "platform-stats single anchor (legacy 0 · lib-confined · consumers+health-gate · joiners 1×3 · compat 全零哨兵 · Q2 本地字面量 0)"; fi
}
platform_stats_anchor
# FEAT-DEV01 等效换皮 P0 (2026-07-06): the task-capacity band literals in
# device-lifecycle.ts must reproduce the retired degradation curve EXACTLY
# (0.25-month-step diff<1e-9, floor, exempt kinds, subsidy display-only) and the
# FEAT-DEV02 credit-ladder literal must be structurally sound (starts at 0,
# contiguous, strictly decreasing creditPct, (0,100], open-ended top band).
# Golden lives in the script — an INTENTIONAL schedule retune must update
# golden + admin canon-numbers.json together.
capacity_curve_parity() {
  if "$NODE_BIN" scripts/check-capacity-curve-parity.mjs >"${VERIFY_LOG_PREFIX}-uni-capacity-parity.log" 2>&1; then
    ok "$(cat "${VERIFY_LOG_PREFIX}-uni-capacity-parity.log")"
  else
    bad "task-capacity curve parity / credit-ladder structure"; sed 's/^/        /' "${VERIFY_LOG_PREFIX}-uni-capacity-parity.log"
  fi
}
capacity_curve_parity


# ── 值域棘轮哨兵(vibe-playbook P2-F 2026-07-22 主人批):档间字号+圆角值集,只拦增量 ──
# 基线 docs/VALUE-LADDER-BASELINE.json;新代码上阶梯(--v5-radius-* / 9 档字号),存量随尺寸迁移工程消化。
value_ladder_gate() {
  if "$NODE_BIN" scripts/value-ladder-sentinel.mjs > "${VERIFY_LOG_PREFIX}-uniapp-value-ladder.log" 2>&1; then
    ok "value-ladder 档间字号/离散圆角 无增量(基线 docs/VALUE-LADDER-BASELINE.json)"
  else
    bad "value-ladder 增量违例 — node scripts/value-ladder-sentinel.mjs 看明细;新代码用 9 档字号 + var(--v5-radius-*)/阶梯值"
    tail -8 "${VERIFY_LOG_PREFIX}-uniapp-value-ladder.log" | sed 's/^/        /'
  fi
}
value_ladder_gate

# ── token-copy 哨兵(C1 批次 2026-07-23):token 色值被抄成字面量 = 另一主题必失配 ──
# 旧的 hex 哨兵只钉 4 个色号且只认 #RRGGBB,rgba() 形式与变 alpha 副本全在盲区
# (purchase-ticker 注释曾自陈「特意挪值以免触发哨兵」= 被绕过的实证)。
# 本门:亮暗异值 token 全量 × hex 3/6/8 位 + rgb()/rgba() × 忽略 alpha 比 RGB。
# 豁免走 docs/TOKEN-COPY-ALLOWLIST.json(reason 必填)。
token_copy_gate() {
  if "$NODE_BIN" scripts/token-copy-sentinel.mjs > "${VERIFY_LOG_PREFIX}-uniapp-token-copy.log" 2>&1; then
    ok "$(tail -1 "${VERIFY_LOG_PREFIX}-uniapp-token-copy.log")"
  else
    bad "token 色值字面副本 — 改 var(--token) 或 color-mix(in srgb, var(--token) N%, transparent)"
    tail -12 "${VERIFY_LOG_PREFIX}-uniapp-token-copy.log" | sed 's/^/        /'
  fi
}
token_copy_gate

# ── 遮罩单源哨兵(C1 批次 2026-07-23):弹层遮罩底色必须走 var(--v5-bg-color-mask) ──
# 起因:清遮罩时用「值」匹配(grep 特定 rgba)只捞到 9/20,漏的 11 个写的是别的值。
# 用值找「扮演某角色的东西」必漏 —— 本门改按角色判(选择器 *-backdrop/*-mask + 内联铺满覆盖层)。
scrim_gate() {
  if "$NODE_BIN" scripts/scrim-single-source.mjs > "${VERIFY_LOG_PREFIX}-uniapp-scrim.log" 2>&1; then
    ok "$(tail -1 "${VERIFY_LOG_PREFIX}-uniapp-scrim.log")"
  else
    bad "弹层遮罩底色未走单源 token"
    tail -10 "${VERIFY_LOG_PREFIX}-uniapp-scrim.log" | sed 's/^/        /'
  fi
}
scrim_gate

# ── 全站层级秩序门(2026-08-04 第 2 轮审计 P1)──
# 起因:滑块人机验证 .cs-layer 从建档起就是 z-index 90,输给 toast(9000)/确认弹窗(9100)/
# 区号半屏(9001)/庆祝层(8900)。实测注册页三个操作点 elementFromPoint 全被 .cc-row 吃掉、
# 把手拖不动,而发码流程正停在它上面等解开 = 死锁。层级此前没有任何机器门:改一个数字
# tsc/verify/i18n 全绿。本门两个正交断言 —— ① 六层阶梯严格递增(解析不到=红,覆盖「删掉
# z-index」这个遍历看不见的方向);② 天花板:全站扫 z-index,白名单外不许 ≥ 滑块(阶梯只
# 遍历已知成员,新加的 9600 浮层要靠这条才看得见)。
zindex_order_gate() {
  if "$NODE_BIN" scripts/zindex-order.mjs > "${VERIFY_LOG_PREFIX}-uniapp-zindex.log" 2>&1; then
    ok "$(tail -1 "${VERIFY_LOG_PREFIX}-uniapp-zindex.log")"
  else
    bad "浮层层级秩序被破坏 — node scripts/zindex-order.mjs 看明细"
    tail -10 "${VERIFY_LOG_PREFIX}-uniapp-zindex.log" | sed 's/^/        /'
  fi
}
zindex_order_gate





# ── 标签内注释哨兵(2026-07-23):HTML 注释卡在标签属性之间 = Vue 模板非法位置 ──
# vue-tsc 不报(只看类型)、浏览器多数时候也照常渲染 → 人眼与既有门双双测不到,归机器层。
tag_comment_gate() {
  if "$NODE_BIN" scripts/tag-comment-gate.mjs > "${VERIFY_LOG_PREFIX}-uniapp-tagcomment.log" 2>&1; then
    ok "$(tail -1 "${VERIFY_LOG_PREFIX}-uniapp-tagcomment.log")"
  else
    bad "注释卡在标签属性之间 — 挪到标签外那一行"
    tail -8 "${VERIFY_LOG_PREFIX}-uniapp-tagcomment.log" | sed 's/^/        /'
  fi
}
tag_comment_gate

# ── 卡数据信任边界(2026-07-28):明文卡号 / CVV 只许住托管组件 ──
# 产品文案向用户承诺「NexGrid 不会接触你的完整卡号」;这句话只能靠代码结构守住,
# 任何人在 hosted-card-vault 之外再写一个卡号 / CVV 输入框,承诺即变不实陈述。
# 判据认「数据绑定」不认关键词(cvvLength / cvvFocused / kind="cvv" 均放行)。
card_data_boundary_gate() {
  if "$NODE_BIN" scripts/card-data-boundary.mjs > "${VERIFY_LOG_PREFIX}-uniapp-cardboundary.log" 2>&1; then
    ok "$(tail -1 "${VERIFY_LOG_PREFIX}-uniapp-cardboundary.log")"
  else
    bad "明文卡字段出现在托管组件之外 — 文案承诺「不会接触你的完整卡号」会变成不实陈述"
    tail -10 "${VERIFY_LOG_PREFIX}-uniapp-cardboundary.log" | sed 's/^/        /'
  fi
}
card_data_boundary_gate








# ── 本地建单权威门(2026-08-11):远端模式下页面不许自己造订单行 ──
# 履约推进已归服务端(store/orders.ts 的 advanceOrder 有闸),但**建单**这一步的闸分散在
# 各购买入口的 SFC 里,store 侧收不了口:createOrder 的返回值在 checkout 那条路上被立刻
# 消费(ord.id),且调用点已越过两步不可逆动作(试用转正 / 旧机下架)——把它改成可空返回,
# 回滚面是残的,比它要防的毛病更险。故这道门守**调用侧的结构不变量**:任何写本地订单行的
# 页面,必须在建单**之前**先判 API 模式。新增购买入口若忘了判,这里立刻报红,而不是等到
# 线上「钱扣了、单子永远停在已支付、机器一台不来」。
# 无违规则不输出,有则输出原因。
_loa_violation() {
  local f="$1" co_line guard_line
  co_line=$(grep -nE "orders\.createOrder\(" "$f" | head -1 | cut -d: -f1)
  [ -z "$co_line" ] && return 0
  # 🔴 必须排掉 import 行:它永远在文件顶部,拿它当「判过了」会让位置判据恒真 ——
  #    红测实证(把真正那道闸挪到建单之后)门照样报绿,即假绿。下面形态 B 就守这一点。
  guard_line=$(grep -nE "remoteApiEnabled" "$f" | grep -vE "^[0-9]+:\s*import\b" | head -1 | cut -d: -f1)
  if [ -z "$guard_line" ]; then
    echo "写本地订单行却全文没判 API 模式 — 远端模式下会造出服务端不认的单"
  elif [ "$guard_line" -gt "$co_line" ]; then
    echo "API 模式判断(行 $guard_line)排在建单(行 $co_line)之后 — 挡不住"
  fi
}

local_order_authority_gate() {
  local violations=0 f why
  while IFS= read -r f; do
    [ -z "$f" ] && continue
    why=$(_loa_violation "$f")
    if [ -n "$why" ]; then
      bad "本地建单权威门:$f $why"
      violations=$((violations + 1))
    fi
  done < <(grep -rlE "orders\.createOrder\(" src/pages/ src/components/ --include=*.vue 2>/dev/null)

  [ "$violations" -eq 0 ] && ok "本地建单权威门 — 覆盖页均在建单前判了 API 模式"
}
local_order_authority_gate
# ── 账单生产者门(z4,2026-08-11):渲染代码存在 ≠ 有生产者 ──
# 缘起:wallet-bills.vue 一直有整套 `type:"withdraw"` 的渲染代码(图标/配色/可点/跳追踪页),
# 但 08-10 的 remote 对齐把提现提交搬到 POST /api/withdrawals 时顺手删掉了页面里的两行
# bills 写入 —— 全仓从此没有任何代码写得出一条正常的提现账单行。剩下的唯一生产者是
# App.vue 里退还 NEX 抵扣费的**冲正**分录(+N NEX),而它要冲正的那条 −N 从没被写过。
# 后果三连:App.vue 的 settleByRef / 两段对账恒空跑;用户被日限拦住时全站没有任何页面
# 答得出「我今天提了哪几笔」;账单上只剩一条平台白送 NEX 的孤行。
# 🔴 因此判据守的是**生产者**不是渲染:出事那天渲染分支一直都在,守它等于没守。
# 判据(ground truth 全部从磁盘取,不手写清单):①BillType 全集解析自类型联合;②扫全站
# 找账单 draft,按「币种 + 方向」(USDT- / UVT+ / seed: 前缀)分类;③实测与脚本内台账
# **双向逐字相等** —— 少一族(生产者被删)红,多一族(新增未登记)也红;④渲染面与
# BillType 全集互相覆盖。细到币种+方向是红测逼出来的:只记「有没有生产者」时,删掉提现
# 主行后 NEX 抵扣腿仍撑着「有 debit 生产者」,门全绿而用户看不到自己提了多少钱。
# 改台账前先跑 `--print` 看实测(本门自己的 swap 那行凭印象手写就被实测当场证伪)。
bill_producer_gate() {
  if "$NODE_BIN" scripts/selfcheck-bill-producers.mjs > "${VERIFY_LOG_PREFIX}-uniapp-bill-producers.log" 2>&1; then
    ok "账单生产者门 — $(tail -1 "${VERIFY_LOG_PREFIX}-uniapp-bill-producers.log")"
  else
    bad "账单生产者门失败 — node scripts/selfcheck-bill-producers.mjs 看明细;改了账单写入就同步台账(--print 看实测)"
    grep -E "^  FAIL" "${VERIFY_LOG_PREFIX}-uniapp-bill-producers.log" | head -8 | sed 's/^/        /'
  fi
}
bill_producer_gate


# 🗑 【2026-08-13 回退】这里曾挂过「提现扣款自愈门」(scripts/withdraw-debit-selfheal-runtime.mjs)。
#    它守的实现 —— App.vue 对账里的扣款补扣格 —— 被 R1 独立审计整格否决并回退,门随之退役,
#    脚本已移入 .trash。留着门守一段不存在的代码只会绿着骗人。
#    重做时注意该门当时被审出的覆盖缺口:注入不跨拍(测不到「失败持续时补到成功为止」)、
#    13 秒墙钟落在 2~3 拍之间(同一份代码两种结论)、状态覆盖 2/11、无跑满基数下限(截断即绿)、
#    夹具继承 demo 种子而非构造。详见 docs/changes/2026-08-13-z6-audit-R1.md。

# ── 接口引用台账门(存量缺陷族,2026-08-04):注释里的接口地址与 PRD 对不上 / 纯属虚构 ──
# 实测 5 处同型:`POST /api/stakes/:id/claim`(PRD 是 /api/staking/)、`POST
# /api/genesis/purchase` 和 `POST /api/swap`(PRD 根本没这接口)、试用转化写成
# `POST /api/orders`(PRD 是 /api/trial/convert)、`POST /api/store/checkout`
# (那是页面路由不是 API)。tsc / 既有 verify 全绿也抓不到 —— 注释不参与编译。
# 判据:扫全部注释行的 /api/ 引用,对哨兵脚本内的台账逐条比对(台账不写在被查文件里,
# 否则改注释顺手改台账 = 门等于没有)。三向红:代码有台账没 / 台账有代码没 / 扫到 0 条。
endpoint_citation_gate() {
  if "$NODE_BIN" scripts/endpoint-citation-sentinel.mjs > "${VERIFY_LOG_PREFIX}-uniapp-endpoint-citation.log" 2>&1; then
    ok "接口引用台账门 — $(tail -1 "${VERIFY_LOG_PREFIX}-uniapp-endpoint-citation.log")"
  else
    bad "接口引用台账门失败 — node scripts/endpoint-citation-sentinel.mjs 看明细"
    grep -E "^  [0-9]+\." "${VERIFY_LOG_PREFIX}-uniapp-endpoint-citation.log" | head -8 | sed 's/^/        /'
  fi
}
endpoint_citation_gate





# 冲突标记哨兵(2026-08-12 立,同一会话内连犯两次后焊):`git add` 对 UU 文件的语义是
# 「标记为已解决」,于是 <<<<<<< / >>>>>>> 会原样进提交。实际发生过 3 个文件带标记入库,
# 其中一个是门脚本本身(里面那根针钉的符号名已经不存在了 —— 假绿)。
# tsc 看不到 .md/.mjs,契约登记门只扫 *.test.mjs,这一族此前天然无人看管。
# 判据构造性:扫全部被 git 跟踪的文本文件,不维护类型清单;候选集塌了本门自己判红(已红测)。




# ── 在途入金单「刷新后必须继续推进」门(2026-08-04 对抗审计)──────────────────
# `scheduleConfirmations` 全仓只在**首次探测到入金时**调用一次,而推进靠内存里的 setTimeout;
# 重绑账号(= 刷新 / 重新登录)只收敛了意向单,链上入金记录一直没人管 —— 于是用户刷新一次,
# 停在 detected|confirming 的单永久失联,页面「确认中」转到天荒地老、钱不入账。
# 这条不需要任何落盘失败就能触发,是每天都会发生的正常操作。
# 判据:① bindAccount 真调 syncChainDeposits ② 只重排 detected|confirming、终态与 dust_hold 不重排
# ③ 已有定时器不重复武装(双推进)④ 推进链路三处落盘失败必须 queue 重排而不是就地放弃
#    (定时器在 step 开头已无条件 delete —— 这个前提本身也是一条断言,它变了上面三条要重新论证)
# 外加红测自证:摘掉判据的目标串,对应断言必须转 false(不许空转)。
deposit_resume_gate() {
  if "$NODE_BIN" scripts/selfcheck-deposit-resume.mjs > "${VERIFY_LOG_PREFIX}-uniapp-deposit-resume.log" 2>&1; then
    ok "在途入金续推门 — $(tail -1 "${VERIFY_LOG_PREFIX}-uniapp-deposit-resume.log")"
  else
    bad "在途入金续推门失败 — node scripts/selfcheck-deposit-resume.mjs 看明细"
    grep -E "^(FAIL|  FAIL)" "${VERIFY_LOG_PREFIX}-uniapp-deposit-resume.log" | head -8 | sed 's/^/        /'
  fi
}
deposit_resume_gate


# ── 账户快照三处字面量字段集一致门(2026-08-04 完全版 A 改动③ 的安全网)──────────
# AccountCloudSnapshot 的字段由**三个各自独立的对象字面量**构造(mergeAccountSnapshots 的
# 返回值 / persistAccountSnapshot 拼的快照 / createSeedSnapshot 的种子),加字段必须同时改三处:
#   漏 merge → 每次合并**静默抹掉**该字段,且只在 base&&latest 都在时才走合并,首写看起来正常;
#   漏 persist → 每次落盘写出 undefined;漏 seed → 新账号该字段归属未定义。
# 这三处**没有任何类型检查能兜住**:TS 只管返回类型,而两处都是「先取出再拼回」的写法,
# 少一个字段照样过编译。判据判**集合**不判成员 —— 判成员的话每加一个字段就要记得加一条判据,
# 而「忘了加」正是本门要防的那件事。外加与类型声明对齐 + 判据红测自证。
snapshot_literals_gate() {
  if "$NODE_BIN" scripts/selfcheck-snapshot-literals.mjs > "${VERIFY_LOG_PREFIX}-uniapp-snap-literals.log" 2>&1; then
    ok "快照字面量一致门 — $(tail -1 "${VERIFY_LOG_PREFIX}-uniapp-snap-literals.log")"
  else
    bad "快照字面量一致门失败 — node scripts/selfcheck-snapshot-literals.mjs 看明细"
    grep -E "^(FAIL|  FAIL)" "${VERIFY_LOG_PREFIX}-uniapp-snap-literals.log" | head -8 | sed 's/^/        /'
  fi
}
snapshot_literals_gate

# ── 账户快照必须无条件写盘 ────────────────────────────────────────────────────
# 2026-08-05:曾在写盘路径上加过「内容没变就跳过」的脏检查,写盘次数 60→40 看着是赚的。
# 真浏览器实测把它推翻:setItem 105KB 只要 102µs,跳一次只省 ~177µs 且只有 1/3 的拍能跳
# (折合 59µs),而判据本身每拍要 1126µs —— **花掉的是省下的约 19 倍**,tick 净慢 ~70%。
# 独立证伪另查出:跳过写会连内存新值一起回退,且判据的安全性压在两条没写下来的不变量上
# (红测把 todayEarnings 塞进排除名单 → 钱当场少算,当时全部哨兵照样绿)。
# 本门拦的不是「跳过写一定错」,而是「没量就凭直觉再走一遍这个方向」。
snapshot_write_gate() {
  if "$NODE_BIN" scripts/selfcheck-snapshot-write.mjs > "${VERIFY_LOG_PREFIX}-uniapp-snap-write.log" 2>&1; then
    ok "快照无条件写盘门 — $(tail -1 "${VERIFY_LOG_PREFIX}-uniapp-snap-write.log")"
  else
    bad "快照无条件写盘门失败 — node scripts/selfcheck-snapshot-write.mjs 看明细"
    grep -E "^(FAIL|  FAIL)" "${VERIFY_LOG_PREFIX}-uniapp-snap-write.log" | head -8 | sed 's/^/        /'
  fi
}
snapshot_write_gate






# ── 守卫存活性门(2026-08-07 · 守卫存活性族第三次复发后的结构根治)──────────────
# 不变量:周期性权限守卫是**安全装置不是业务循环**,只随前台/后台成对开关。
# 前两轮只修「武装侧」(读取口归一 / onShow 无条件启动),没人动「解除武装侧」——
# stopQuestWatch() 藏在 stopBusinessLoops() 里显得天经地义,于是每一处「本页不该跑业务」
# 都会顺手关掉全站唯一的周期守卫;H5 的 App 级 onShow 不随应用内跳转触发 = 关了就没得再开。
# 本门守四条不变量,并每次运行对内存副本做四组缺陷注入自证判据还活着(判据死了也判红)。
guard_liveness_gate() {
  if "$NODE_BIN" scripts/selfcheck-guard-liveness.mjs > "${VERIFY_LOG_PREFIX}-uniapp-guard-liveness.log" 2>&1; then
    ok "守卫存活性门 — $(tail -1 "${VERIFY_LOG_PREFIX}-uniapp-guard-liveness.log")"
  else
    bad "守卫存活性门失败 — node scripts/selfcheck-guard-liveness.mjs 看明细"
    grep -E "^(FAIL|  FAIL)" "${VERIFY_LOG_PREFIX}-uniapp-guard-liveness.log" | head -8 | sed 's/^/        /'
  fi
}
guard_liveness_gate


# ── 业务循环存活性门(2026-08-08 · 守卫存活性同根因第三条腿)────────────────────
# 静态评审页必须停业务，但 H5 站内返回业务页不会重发 App.onShow；由常驻守卫
# 重新鉴权并经唯一集中出口幂等恢复。门内含十一组撤回/漏接/孤儿/递归 interval/timeout 变异红测。
business_loop_liveness_gate() {
  if "$NODE_BIN" scripts/selfcheck-business-loop-liveness.mjs > "${VERIFY_LOG_PREFIX}-uniapp-business-loop-liveness.log" 2>&1; then
    ok "业务循环存活性门 — $(tail -1 "${VERIFY_LOG_PREFIX}-uniapp-business-loop-liveness.log")"
  else
    bad "业务循环存活性门失败 — node scripts/selfcheck-business-loop-liveness.mjs 看明细"
    grep -E "^(FAIL|  FAIL)|AssertionError" "${VERIFY_LOG_PREFIX}-uniapp-business-loop-liveness.log" | head -8 | sed 's/^/        /'
  fi
}
business_loop_liveness_gate


# ── 守卫存活性 · 行为门 ────────────────────────────────────────────────────────
# 上面那道是结构门(看代码形状)。这一族三轮出了三种形状,独立审计 2026-08-07 实测
# 7 种改法能让缺陷复活而结构门全绿 —— 所以再加一道**只看行为**的:登出的人还能不能
# 停在业务页上。代码怎么重构都拦得住。自带反向对照(已登录不许被误踢)与覆盖面 witness
# (读不到路由即判红,P-080:探不到 ≠ 无违例)。
# ── 自造控件键盘可达性 · 构造性门 ──────────────────────────────────────────────
# 本仓禁用原生 <button>(P-036),于是每个自造按钮都得自己写键盘支持 —— 2026-08-11 实测
# 151 处没写(焦点停得上去、按 Enter 没反应)。修法不是逐个补,是补上缺失的平台层
# (src/lib/a11y-activate.ts):声明 role + tabindex 就得到键盘激活,和原生 <button> 一样。
# 这道门守契约的两端:半个承诺(只写 role 或只写 tabindex)会红,平台层被删/未挂载也会红。
# 判据遍历全仓每一个模板元素,不枚举控件名——枚举式判据在这仓被绕过过太多次。
a11y_activate_gate() {
  if "$NODE_BIN" scripts/a11y-activate-gate.mjs > "${VERIFY_LOG_PREFIX}-uni-a11y-activate.log" 2>&1; then
    # 🔴 取带 ✓ 的那行,不能用 head -1:门会先把「判不出」清单打到 stderr,
    # head -1 抓到的是空行 → PASS 不带样本量,一眼看不出它到底扫了多少(本仓禁止这种绿)。
    ok "$(grep -a '✓' "${VERIFY_LOG_PREFIX}-uni-a11y-activate.log" | head -1 | sed 's/^ *✓ *//')"
    grep -a 'ⓘ' "${VERIFY_LOG_PREFIX}-uni-a11y-activate.log" | sed 's/^/        /'
  else
    bad "自造控件键盘可达性门失败 — node scripts/a11y-activate-gate.mjs 看明细"
    tail -14 "${VERIFY_LOG_PREFIX}-uni-a11y-activate.log" | sed 's/^/        /'
  fi
  for g in radio-group-keyboard-gate input-accessible-name-gate; do
    if "$NODE_BIN" "scripts/$g.mjs" > "${VERIFY_LOG_PREFIX}-uni-$g.log" 2>&1; then
      ok "$(tail -1 "${VERIFY_LOG_PREFIX}-uni-$g.log")"
    else
      bad "$g 失败 — node scripts/$g.mjs 看明细"
      tail -14 "${VERIFY_LOG_PREFIX}-uni-$g.log" | sed 's/^/        /'
    fi
  done
}
a11y_activate_gate

echo -e "${C}━━ result: ${G}$pass pass${N}, $( [ $fail -gt 0 ] && echo -e "${R}$fail fail${N}" || echo -e "${G}0 fail${N}" )$( [ $known -gt 0 ] && echo -e ", ${Y}$known known-red${N}" ) ━━${N}"
[ $fail -eq 0 ]
