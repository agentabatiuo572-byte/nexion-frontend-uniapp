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
//   curl -X POST localhost:5239/__topup/scene -d '{"orderPaid":true}'         (order scenes: the next order read is paid)
//
// Scenes: off (everything from upstream), new-user, preparing, paused-other, paused-none, verify, unknown (connection
// dropped), unknown-503, unknown-timeout (no answer), progress,
// credit-paused, policy-error, all-closed. Order scenes use upstream's orderTopupState (/__demo/state) with scene "off";
// orderPaid / orderCovered rewrite the order read.
import http from "node:http";

const upstream = new URL(process.env.UPSTREAM || "http://127.0.0.1:5238");
const port = Number(process.env.PORT || 5239);
let scene = "off", sceneAt = Date.now(), firstAddressAt = null, orderPaid = false, orderCovered = false;
const log = [];

const ADDRESS = { BEP20: "0x8f3a5c1e9b2d47a6c0e4f1b7d3a95c2e6f08b4d1", ERC20: "0x2b7e4c9a1f6d38e5b0a7c2f49d1e6b3a8c5f0e72" };
const policyRow = (network, enabled) => ({ network, enabled, disabledReason: enabled ? null : "CREGIS_DEPOSIT_PAUSED",
  confirmations: 15, feeUsdt: 0, feeUsdtExact: "0", minDepositUsdt: 5, minDepositUsdtExact: "5" });
const ready = (network, creditEnabled = true) => ({ enabled: true, creditEnabled, network, address: ADDRESS[network],
  confirmations: 15, feeUsdt: 0, feeUsdtExact: "0", minDepositUsdt: 5, minDepositUsdtExact: "5" });
const closed = (network, reason) => ({ enabled: false, creditEnabled: false, network, reason });
const hex64 = (seed) => "0x" + seed.repeat(64).slice(0, 64);
const deposit = (id, network, gross, status, createdAt, creditedAt) => ({
  network, depositId: id, txHash: hex64(id.slice(-1)), address: ADDRESS[network],
  grossAmountUsdt: gross, grossAmountUsdtExact: String(gross),
  creditedUsdt: status === "CREDITED" ? gross : 0, creditedUsdtExact: status === "CREDITED" ? String(gross) : "0",
  confirmations: 0, requiredConfirmations: 15, status, createdAt, creditedAt: creditedAt ?? null });

function fixture(path, network) {
  const elapsed = Date.now() - sceneAt;
  if (path === "/api/deposits/policy") {
    if (scene === "policy-error") return { status: 503, body: { code: 503, message: "CREGIS_POLICY_UNAVAILABLE", data: null } };
    if (scene === "all-closed") return { data: { networks: [policyRow("BEP20", false), policyRow("ERC20", false)] } };
    if (scene === "paused-none") return { data: { networks: [policyRow("BEP20", false), policyRow("ERC20", true)] } };
    return { data: { networks: [policyRow("BEP20", true), policyRow("ERC20", true)] } };
  }
  if (path === "/api/deposits/address") {
    firstAddressAt ??= Date.now();
    if (scene === "preparing" && Date.now() - firstAddressAt < 12_000) return { data: closed(network, "CREGIS_ADDRESS_PREPARING") };
    if (scene === "paused-other") return { data: network === "ERC20" ? closed(network, "CREGIS_DEPOSIT_NETWORK_UNAVAILABLE") : ready(network) };
    if (scene === "paused-none") return { data: closed(network, "CREGIS_DEPOSIT_PAUSED") };
    if (scene === "verify") return { status: 409, body: { code: 409, message: "CREGIS_ADDRESS_REQUIRES_REVIEW", data: null } };
    if (scene === "unknown") return { drop: true };
    if (scene === "unknown-503") return { status: 503, body: { code: 503, message: "CREGIS_CHAIN_NOT_FINALIZED", data: null } };
    if (scene === "unknown-timeout") return { hang: true };
    if (scene === "credit-paused") return { data: ready(network, false) };
    return { data: ready(network) };
  }
  if (path === "/api/deposits") {
    if (scene !== "progress") return { data: [] };
    const opened = sceneAt - 60_000;
    return { data: [
      deposit("CR-1003", "ERC20", 120, elapsed < 25_000 ? "CONFIRMING" : "CREDITED", opened + 30_000, elapsed < 25_000 ? null : Date.now()),
      deposit("CR-1002", "ERC20", 2, "DUST_HOLD", opened),
    ] };
  }
  return null;
}

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

function forward(req, res, rewrite) {
  const proxied = http.request({ host: upstream.hostname, port: upstream.port, path: req.url, method: req.method,
    headers: { ...req.headers, host: upstream.host } }, (up) => {
    if (!rewrite) { res.writeHead(up.statusCode, up.headers); up.pipe(res); return; }
    const chunks = [];
    up.on("data", (chunk) => chunks.push(chunk));
    up.on("end", () => {
      let body = Buffer.concat(chunks).toString("utf8");
      try { const json = JSON.parse(body); if (json?.data) rewrite(json.data); body = JSON.stringify(json); } catch { /* pass through */ }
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
    if (typeof update.scene === "string") { scene = update.scene; sceneAt = Date.now(); firstAddressAt = null; log.length = 0; orderPaid = orderCovered = false; }
    if (typeof update.orderPaid === "boolean") orderPaid = update.orderPaid;
    if (typeof update.orderCovered === "boolean") orderCovered = update.orderCovered;
    return send(res, 200, { scene, orderPaid, orderCovered });
  }
  if (url.pathname === "/__topup/log") return send(res, 200, { scene, addressRequests: log });
  if (req.method === "GET" && url.pathname === "/api/deposits/address")
    log.push({ at: new Date().toISOString(), network: url.searchParams.get("network"), scene });
  if (req.method === "GET" && /^\/api\/app\/orders\/[^/]+\/usdt-topup$/.test(url.pathname) && (orderPaid || orderCovered)) {
    return forward(req, res, (data) => {
      if (orderPaid) Object.assign(data, { state: "PAID", canonicalStatus: "paid", payable: false, blocker: "NONE", openIntent: null,
        reviewReason: null, deadlineAt: null, paidAt: new Date().toISOString(), paidAmountUsdt: data.amountDueUsdt });
      else Object.assign(data, { walletAvailableUsdt: data.amountDueUsdt, shortfallUsdt: "0", suggestedTransferUsdt: "0" });
    });
  }
  const answer = scene !== "off" && req.method === "GET" ? fixture(url.pathname, url.searchParams.get("network")) : null;
  if (!answer) return forward(req, res);
  if (answer.drop) { setTimeout(() => req.socket.destroy(), 300); return; }
  if (answer.hang) return; // never answers: the App's 12 s timeout decides
  return send(res, answer.status ?? 200, answer.body ?? { code: 0, message: "OK", data: answer.data });
}).listen(port, "127.0.0.1", () => console.log(`topup fixtures: http://127.0.0.1:${port}/preview (upstream ${upstream.origin})`));
