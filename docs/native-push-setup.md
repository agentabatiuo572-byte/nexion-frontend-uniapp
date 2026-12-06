# 原生通知：FCM / APNs 配置与验收

> **精简摘要（2026-12-06）**：原 68 行（9.4 KB），完整原文归档于 git `48b7f78e7`（`git show 48b7f78e7:docs/native-push-setup.md`）。

> **H5 Lite 说明**：本文仅供 App 参考。H5 Lite 没有系统推送，不使用原生推送模块，站内通知照常。
2026-10-30。需求与最新验收以管理端仓库 `docs/PRD/specs/FEAT-NATIVE-PUSH-BATCH1-20261029.md` 为准。本指南说明当前直连方案，不代表已批准生产启用。

## 身份与环境

- 保留 DCloud 国际应用 `UVELProduction`，DCloud AppID 为 `__UNI__G77FFD9D`；Android 使用 FCM，iOS 使用 APNs，不需要开通 UniPush/UniCloud，不使用旧 CID。
- TEST 与正式共用 Android 包名/iOS Bundle ID `ai.uvel.app`、Firebase 项目 `uvel-test-push` 和获准推送凭据。iOS TEST 使用 TestFlight 分发签名及 **Production APNs**，topic 为 `ai.uvel.app`；开发签名的 Sandbox 包不能冒用该
- 业务 API、数据库、会话、消息队列和启停开关仍按环境独立。构建时明确注入 `VITE_NEXGRID_API_BASE_URL`；共用标识/凭据不提供跨后端令牌互斥，切换环境前需在线撤销旧绑定并退出登录。同包名不能并存，TEST 验收只面向已获准安装。

## 客户端与打包

