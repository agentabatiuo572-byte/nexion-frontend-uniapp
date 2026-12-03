#!/usr/bin/env node
// Preview fixtures for the USDT top-up address flow (04 §4.4). A small proxy in front of prototype-preview-server.mjs:
// it forwards everything, answers GET /api/deposits/policy, /api/deposits/address and /api/deposits from the selected
// scene, and logs every /api/deposits/address request it sees (the address flow's request count).
//
//   node scripts/prototype-preview-server.mjs            (PORT=5238, DEMO_BUILD_ROOT=<this build>)
//   UPSTREAM=http://127.0.0.1:5238 PORT=5239 node scripts/topup-flow-preview.mjs
//   open http://127.0.0.1:5239/preview
//   curl -X POST localhost:5239/__topup/scene -d '{"scene":"new-user"}'      (resets the log and the scene clock)
//   curl localhost:5239/__topup/log                                           (address requests: time, network, scene)
//   curl -X POST localhost:5239/__topup/scene -d '{"orderEvent":"credit"}'   (order scenes: a deposit covers the order)
//   curl -X POST localhost:5239/__topup/scene -d '{"orderEvent":"pay"}'      (order scenes: the order is then paid)
//   curl -X POST localhost:5239/__topup/scene -d '{"fee":"0.005"}'           (the policy's fee changes; null restores 0)
//   curl -X POST localhost:5239/__topup/scene -d '{"policyFails":true}'      (policy reads fail until set back to false)
//   curl -X POST localhost:5239/__topup/scene -d '{"walletFails":1}'         (the next N wallet reads answer 503)
//   curl -X POST localhost:5239/__topup/scene -d '{"holdDeposits":8000}'     (deposit-list replies wait this long; 0 stops)
//   curl -X POST localhost:5239/__topup/scene -d '{"closeNetworks":["BEP20"]}' (the policy closes these networks and their
//                                                                            address reads answer paused; [] reopens)
//
// Scenes: off (everything from upstream), new-user (this device's address records cleared), obtained-bep20 (this device
// has fetched BEP20 for the preview account), preparing, paused-other, paused-none, verify, unknown (connection dropped),
// unknown-503, unknown-timeout (no answer), progress, credit-paused, policy-error, all-closed, legacy-unknown.
// paused-none and credit-paused open first so the confirm can be reached; their closing event happens with the first
// address request, and every policy and address read that arrives after it follows the closed state (review F05).
// credit-paused's first address reply turns credit off with the address kept. The device has already agreed BEP20 for the
// preview account (as obtained-bep20), so BEP20 opens its address page directly: the page holds the open policy it read
// before the address and shows the credit-paused ticket until its next policy read (about 30–45 s, or the next show);
// ERC20 through the confirm reads the policy after the reply and goes straight to the closed state.
// paused-other: ERC20's address answers network unavailable; every policy read after that refusal closes ERC20 and keeps
// BEP20 open (backend b5eea8787 checks the provider's address asset in the policy, B160; review F06).
// progress starts with the address page's first progress read: confirming for 25 s, then credited. The credit is posted
// once to the shared demo wallet upstream as the same deposit (id, transaction hash, the address the page shows) with the
// actual credit time, and its row is what the list answers, so the list, the wallet and the bills read the same entry
// (review N04, F07).
// Order scenes use upstream's orderTopupState (/__demo/state) with scene "off"; orderEvent posts the shared demo event
// (wallet deposit, or the order paid from the wallet), so 「查看订单」, the wallet and pay read the same story.
import http from "node:http";

const upstream = new URL(process.env.UPSTREAM || "http://127.0.0.1:5238");
const port = Number(process.env.PORT || 5239);
let scene = "off", sceneAt = Date.now(), firstAddressAt = null, progressAt = null;
// credit-paused: when credit turned off; paused-other: when ERC20's address was refused.
let creditPausedAt = null, erc20RefusedAt = null;
// progress: the credit posted upstream for this scene run (one per run).
let progressCredit = null;
// Live policy events for the confirm (review R02): a new fee, or policy reads failing. Live read controls for the wallet
// refresh after a credit (N05) and the address page's foreground read (R06).
let feeOverride = null, policyFails = false, walletFails = 0, holdDeposits = 0, closedNetworks = [];
const log = [], walletReads = [], depositReads = [];

const ADDRESS = { BEP20: "0x8f3a5c1e9b2d47a6c0e4f1b7d3a95c2e6f08b4d1", ERC20: "0x2b7e4c9a1f6d38e5b0a7c2f49d1e6b3a8c5f0e72" };
const policyRow = (network, open) => { const enabled = open && !closedNetworks.includes(network); return { network, enabled,
  ...(scene !== "legacy-unknown" && { state: enabled ? "AVAILABLE" : "UNAVAILABLE" }), disabledReason: enabled ? null : "CREGIS_DEPOSIT_PAUSED",
  confirmations: 15, feeUsdt: Number(feeOverride ?? "0"), feeUsdtExact: feeOverride ?? "0", minDepositUsdt: 5, minDepositUsdtExact: "5" }; };
const ready = (network, creditEnabled = true) => ({ enabled: true, creditEnabled, network, address: ADDRESS[network],
  confirmations: 15, feeUsdt: 0, feeUsdtExact: "0", minDepositUsdt: 5, minDepositUsdtExact: "5" });
const closed = (network, reason) => ({ enabled: false, creditEnabled: false, network, reason });
const hex64 = (seed) => "0x" + seed.repeat(64).slice(0, 64);
const settled = (status) => status === "CREDITED" || status === "DUST_HOLD";
const deposit = (id, network, gross, status, createdAt, creditedAt) => ({
  network, depositId: id, txHash: hex64(id.slice(-1)), address: ADDRESS[network],
  grossAmountUsdt: gross, grossAmountUsdtExact: String(gross),
  creditedUsdt: status === "CREDITED" ? gross : 0, creditedUsdtExact: status === "CREDITED" ? String(gross) : "0",
  // Confirmations stay 0 until the server settles a deposit (CregisDepositMapper); a settled one carries the required 15.
  confirmations: settled(status) ? 15 : 0, requiredConfirmations: 15, status, createdAt, creditedAt: creditedAt ?? null });

// paused-none closes ERC20 with the first address request; credit-paused turns credit off then (the stable state hides both
// networks, CregisDepositService networkPolicy).
const isClosed = () => scene === "paused-none" && firstAddressAt !== null || scene === "credit-paused" && creditPausedAt !== null;

// progress: the one deposit of this scene run, confirming then credited under the same identity (review F07).
const progressDeposit = () => ({ depositId: `CR-9${String(sceneAt).slice(-6)}`, txHash: "0x" + sceneAt.toString(16).padStart(64, "0") });

async function creditProgress(createdAt) {
  const { depositId, txHash } = progressDeposit();
  const reply = await fetch(new URL("/__demo/state", upstream), { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ topupFlowDeposit: { network: "ERC20", creditedUsdt: "120", createdAt, depositId, txHash,
      address: ADDRESS.ERC20, creditedAt: Date.now() } }) });
  const row = (await reply.json()).topupFlowDeposit;
  if (!row) throw new Error("PREVIEW_DEPOSIT_NOT_RECORDED");
  return row;
}

async function fixture(path, network) {
  if (path === "/api/deposits/policy") {
    if (policyFails) return { status: 503, body: { code: 503, message: "CREGIS_POLICY_UNAVAILABLE", data: null } };
    if (scene === "policy-error") return { status: 503, body: { code: 503, message: "CREGIS_POLICY_UNAVAILABLE", data: null } };
    if (scene === "all-closed" || scene === "legacy-unknown" || isClosed()) return { data: { networks: [policyRow("BEP20", false), policyRow("ERC20", false)] } };
    if (scene === "paused-none") return { data: { networks: [policyRow("BEP20", false), policyRow("ERC20", true)] } };
    if (scene === "paused-other" && erc20RefusedAt !== null) {
      return { data: { networks: [policyRow("BEP20", true), { ...policyRow("ERC20", false), disabledReason: "ADDRESS_ASSET_UNAVAILABLE" }] } };
    }
    return { data: { networks: [policyRow("BEP20", true), policyRow("ERC20", true)] } };
  }
  if (path === "/api/deposits/address") {
    firstAddressAt ??= Date.now();
    if (scene === "all-closed" || scene === "legacy-unknown") return { data: closed(network, "CREGIS_DEPOSIT_PAUSED") };
    if (closedNetworks.includes(network)) return { data: closed(network, "CREGIS_DEPOSIT_PAUSED") };
    if (scene === "credit-paused" && isClosed()) return { data: closed(network, "CREGIS_DEPOSIT_PAUSED") };
    if (scene === "credit-paused") { creditPausedAt = Date.now(); return { data: ready(network, false) }; }
    if (scene === "preparing" && Date.now() - firstAddressAt < 12_000) return { data: closed(network, "CREGIS_ADDRESS_PREPARING") };
    if (scene === "paused-other" && network === "ERC20") { erc20RefusedAt ??= Date.now(); return { data: closed(network, "CREGIS_DEPOSIT_NETWORK_UNAVAILABLE") }; }
    if (scene === "paused-other") return { data: ready(network) };
    if (scene === "paused-none") return { data: closed(network, "CREGIS_DEPOSIT_PAUSED") };
    if (scene === "verify") return { status: 409, body: { code: 409, message: "CREGIS_ADDRESS_REQUIRES_REVIEW", data: null } };
    if (scene === "unknown") return { drop: true };
    if (scene === "unknown-503") return { status: 503, body: { code: 503, message: "CREGIS_CHAIN_NOT_FINALIZED", data: null } };
    if (scene === "unknown-timeout") return { hang: true };
    return { data: ready(network) };
  }
  if (path === "/api/deposits") {
    if (scene !== "progress") return { data: [] };
    // The story starts with the address page's first progress read (a list read after an address read), not the scene pick.
    if (firstAddressAt !== null) progressAt ??= Date.now();
    const confirming = progressAt === null || Date.now() - progressAt < 25_000;
    const opened = sceneAt - 60_000;
    const dust = deposit("CR-9001", "ERC20", 2, "DUST_HOLD", opened);
    if (confirming) return { data: [{ ...deposit("CR-9002", "ERC20", 120, "CONFIRMING", opened + 30_000), ...progressDeposit() }, dust] };
    progressCredit ??= creditProgress(opened + 30_000).catch((error) => { progressCredit = null; throw error; });
    return { data: [await progressCredit, dust] };
  }
  return null;
}

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

function forward(req, res, rewrite) {
  const headers = { ...req.headers, host: upstream.host };
  if (rewrite) { headers["accept-encoding"] = "identity"; delete headers["if-none-match"]; delete headers["if-modified-since"]; }
  const proxied = http.request({ host: upstream.hostname, port: upstream.port, path: req.url, method: req.method, headers }, (up) => {
    if (!rewrite) { res.writeHead(up.statusCode, up.headers); up.pipe(res); return; }
    const chunks = [];
    up.on("data", (chunk) => chunks.push(chunk));
    up.on("end", () => {
      const body = rewrite(Buffer.concat(chunks).toString("utf8"));
      const headers = { ...up.headers };
      delete headers["content-length"];
      delete headers["content-encoding"];
      res.writeHead(up.statusCode, headers);
      res.end(body);
    });
  });
  proxied.on("error", () => { if (!res.headersSent) send(res, 502, { code: 502, message: "UPSTREAM_UNAVAILABLE", data: null }); });
  req.pipe(proxied);
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  if (url.pathname === "/__topup/scene" && req.method === "POST") {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const update = JSON.parse(raw || "{}");
    if (typeof update.scene === "string") {
      scene = update.scene; sceneAt = Date.now(); firstAddressAt = progressAt = creditPausedAt = erc20RefusedAt = progressCredit = null;
      walletFails = holdDeposits = 0; closedNetworks = []; log.length = walletReads.length = depositReads.length = 0;
      feeOverride = null; policyFails = false;
    }
    if (update.fee !== undefined) feeOverride = update.fee === null ? null : String(update.fee);
    if (typeof update.policyFails === "boolean") policyFails = update.policyFails;
    if (Number.isSafeInteger(update.walletFails)) walletFails = update.walletFails;
    if (Number.isSafeInteger(update.holdDeposits)) holdDeposits = update.holdDeposits;
    if (Array.isArray(update.closeNetworks)) closedNetworks = update.closeNetworks.filter((name) => name === "BEP20" || name === "ERC20");
    if (update.orderEvent === "credit" || update.orderEvent === "pay") {
      const reply = await fetch(new URL("/__demo/state", upstream), { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ orderTopupEvent: update.orderEvent }) });
      const body = await reply.json();
      return send(res, reply.status, { scene, orderEvent: update.orderEvent, message: body.message ?? "OK" });
    }
    return send(res, 200, { scene });
  }
  if (url.pathname === "/__topup/log") return send(res, 200, { scene, addressRequests: log, walletReads, depositReads });
  if (req.method === "GET" && url.pathname === "/api/deposits/address")
    log.push({ at: new Date().toISOString(), network: url.searchParams.get("network"), scene });
  if (req.method === "GET" && url.pathname === "/api/devices/earnings") {
    walletReads.push({ at: new Date().toISOString(), failed: walletFails > 0 });
    if (walletFails > 0) { walletFails -= 1; return send(res, 503, { code: 503, message: "PREVIEW_WALLET_UNAVAILABLE", data: null }); }
  }
  if (req.method === "GET" && url.pathname === "/api/deposits") {
    depositReads.push({ at: new Date().toISOString(), held: holdDeposits });
    if (holdDeposits > 0) await new Promise((resolve) => setTimeout(resolve, holdDeposits));
  }
  // The App page itself: new-user clears this device's address records, obtained-bep20 and credit-paused write BEP20
  // obtained for the preview account (user:900001), before the App starts. A Lite build made with UNI_H5_BASE=/h5-lite/ is
  // opened by prototype-preview.html under /h5-lite/, so that entry gets the same seed.
  if (req.method === "GET" && /^\/(h5-lite\/)?(index\.html)?$/.test(url.pathname) && ["new-user", "obtained-bep20", "credit-paused"].includes(scene)) {
    const key = "uvel-usdt-address-consent-accounts-v1";
    const seed = scene === "new-user" ? `localStorage.removeItem(${JSON.stringify(key)})`
      : `localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(JSON.stringify({ type: "object", data: { "user:900001": { BEP20: "obtained" } } }))})`;
    return forward(req, res, (html) => html.replace("<head>", `<head><script>${seed}</script>`));
  }
  const answer = scene !== "off" && req.method === "GET" ? await fixture(url.pathname, url.searchParams.get("network")) : null;
  if (!answer) return forward(req, res);
  if (answer.drop) { setTimeout(() => req.socket.destroy(), 300); return; }
  if (answer.hang) return; // never answers: the App's 12 s timeout decides
  return send(res, answer.status ?? 200, answer.body ?? { code: 0, message: "OK", data: answer.data });
}).listen(port, "127.0.0.1", () => console.log(`topup fixtures: http://127.0.0.1:${port}/preview (upstream ${upstream.origin})`));
