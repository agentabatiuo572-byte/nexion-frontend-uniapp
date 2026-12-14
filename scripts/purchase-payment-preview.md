# 购买付款预览

- 银行卡购买付款在预览服务器上打开本地模拟收银台。关闭后重新打开可核对同一付款单号。
- 先用「一直等待到账」建立付款单。通过 `POST /__demo/state` 设置 `{"paymentState":"read-error"}` 可在当前 App 页面模拟读取返回 503。通过接口切换可保留当前页面，观察下一次静默读取。
- 「购买 USDT 走充值（B157）」在预览面板「演示状态」里选，或 `POST /__demo/state` 设置 `{"purchaseTopupState":"on"}`：付款政策下发 `purchaseUsdtRoutes`，试用转购、以旧换新、保留旧机购机的 BEP20／ERC20 报价和建单返回 409 `PURCHASE_USDT_USE_TOPUP`，试用可选网络加上 ERC20。`"stale"` 先不下发路由，第一次 USDT 报价或建单返回一次 409 后才下发，用来看弹层转去充值；`"create-409"` 报价照常通过，建单返回一次 409 后才下发路由，用来看建单时的兜底。默认 `"off"` 照旧建外部付款单。保留旧机购机用 `{"tradeinRecoveryState":"keep-unpaid"}` 进入「继续本笔支付」。余额改够用 `{"topupFlowDeposit":{"network":"BEP20","creditedUsdt":"500"}}` 记一笔已到账的充值。
- `intent-missing` 模拟测试环境清理了服务端已有的未到账付款单和对应占用。按原单号读取返回 404 `PURCHASE_PAYMENT_INTENT_NOT_FOUND`，按原命令查不到付款，订单和名额占用随之清除。原报价在有效期内可按正常规则校验。此档用于验收客户端精确 404 的静默清理。正常付款失败、超时与后续付款流程分别用 `bank-failed` 和 `expired` 档，原付款单保留为 `EXPIRED`。
- `bank-failed` 只让银行卡付款失败。切到此档前还没到账的 USDT 付款继续等待，宽限结束后按超时关闭；已收到付款的照常开通；切档后新建的 USDT 付款照常到账。
