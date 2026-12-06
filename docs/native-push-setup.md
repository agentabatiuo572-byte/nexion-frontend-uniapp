# 原生通知：FCM / APNs 配置与验收

> **精简摘要（2026-12-06）**：原 79 行（11.1 KB），完整原文归档于 git `f62d1040b`（`git show f62d1040b:docs/native-push-setup.md`）。

2026-10-30。需求与最新验收以管理端仓库 `docs/PRD/specs/FEAT-NATIVE-PUSH-BATCH1-20261029.md` 为准。本指南说明当前直连方案，不代表已批准生产启用。

## 身份与环境

- 保留 DCloud 国际应用 `UVELProduction`，DCloud AppID 为 `__UNI__G77FFD9D`；Android 使用 FCM，iOS 使用 APNs，不需要开通 UniPush/UniCloud，不使用旧 CID。
- Android 继续使用包名 `ai.uvel.app` 和 Firebase 项目 `uvel-test-push`。从 iOS TEST 构建 `2026112301` 起，极光应用使用 `UVEL TEST`，Bundle ID 和 APNs topic 均为 `ai.uvel.app.test`。iOS 正式包使用极光应用 `UVEL` 和 Bu
- 业务 API、数据库、会话、消息队列和启停开关仍按环境独立。构建时明确注入 `VITE_NEXGRID_API_BASE_URL`；共用标识/凭据不提供跨后端令牌互斥，切换环境前需在线撤销旧绑定并退出登录。同包名不能并存，TEST 验收只面向已获准安装。

## 客户端与打包

1. 在隔离构建 stage 注入获准 AppID、包名、签名及版本；共享源码根 AppID 保持空值。保留 `src/manifest.json` 的基础 `Push: {}`、Android/iOS 两端 `pushRegisterMode: "manual"`，不增加 `sdkConfigs.push` 供应商配置。基础 Push 是 iOS 生命周期
