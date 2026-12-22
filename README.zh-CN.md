# dsh-plugin-looppilot

[English](README.md) | 简体中文

> **如果对你的项目有帮助，欢迎介绍我工作！**

**[LoopPilot](https://github.com/tutict/LoopPilot) 的官方 DeepSeek Harness（`dsh`）组合包插件。**

通过 Cordis（`ctx.skills`）把 LoopPilot 的 79 个纯运行时协议文件随包注入 DeepSeek Harness，并附带 **4 个可配置、零入侵的 Cordis 运行时硬守卫**，把 LoopPilot 的核心执行纪律直接落到 Agent 生命周期与工具执行流水线中。

- **零构建门槛**：采用纯 ESM JavaScript 交付（无 TypeScript `prepare` 编译步骤，使用 `pnpm >= 10` 直接从 GitHub 安装也无需额外配置 `allowBuilds`）。
- **单一协议真源**：通过 `scripts/sync-upstream.mjs` 从上游 `tutict/LoopPilot` 指定发布标签同步 79 个纯运行时文件并记录 `assets/loop-pilot/upstream-pin.json`（不含上游测试与评估语料）。
- **深度复用 DSH 原生能力**：直接衔接 `ctx.skills`、`ctx.tools`、`ctx.systemPrompt`、`ctx.approval` 与 `ctx.goals`，绝不另起第二套 Planner 或后台服务。

## 安装到 DeepSeek Harness

### 通过 `dsh plugin add` 安装（推荐）

```sh
# 直接从 npm 安装（推荐）
dsh plugin --profile default add dsh-plugin-looppilot

# 或直接从 GitHub 安装（无需构建授权）
dsh plugin --profile default add github:tutict/dsh-plugin-looppilot
```

### 通过本地 `--patch` 覆盖层调试

```yaml
# looppilot.patch.yml
- insert:
    - id: looppilot
      name: '/absolute/path/to/dsh-plugin-looppilot/src/index.js'
```

```sh
dsh --profile demo --patch ./looppilot.patch.yml --dump-config
```

## 核心能力

### 1. 随包 LoopPilot Skill（`ctx.skills`）
- 在 `BUNDLED_SKILL_RANK`（`600`）注册 `loop-pilot`（模型与用户均可调用）及可选 `/lp` 短别名（仅用户显式调用）。
- 通过 `resourceBase` 目录暴露全部 79 个纯运行时文件，供 DSH 按需读取根因诊断、条件式红绿、架构防腐化/ADR、Full Loop 速查与端到端示例。

### 2. 可选 Cordis 运行时硬守卫

| 守卫模块 | 挂载的 DSH Cordis 接口 | 核心纪律 | 默认配置 |
| --- | --- | --- | --- |
| **重复失败熔断器** | `tools/result` + `tools/pre-execute` + `ctx.systemPrompt` | 追踪连续完全相同的失败工具调用；达阈值后注入根因诊断提示，`strict` 模式下直接拒绝原样重复 | `repeatFailureMode: 'nudge'`，`repeatFailureThreshold: 2` |
| **完工证据守卫** | `tools/result` + `agent/turn-stopping` | 本轮改了文件却未运行任何测试/构建/静态检查时，在停机前温和提醒 1 次（每轮上限 1 次，防死循环） | `stopEvidenceMode: 'nudge'` |
| **高危边界守卫** | `tools/pre-execute` -> `ctx.approval` | 对 `git push`、`git reset --hard`、`git clean -f`、`gh release create`、`npm/pnpm publish` 返回 `ask` 交由 DSH 原生审批弹窗 | `highRiskShellGuard: 'ask'` |
| **原生 Goal 预算协同** | `ctx.goals.get(agent)` + `agent/inbox/claimed` + `session/event` + `ctx.systemPrompt` | 实时读取活跃 Goal 轮次进度（含会话恢复），逼近 `maxGoalRounds` 上限时动态提醒收敛交付、准备 `Budget Stop` 与根 `CHECKPOINT.md` | `goalBudgetBridge: true`，`budgetWarningRemaining: 2` |

## 同步上游与本地测试

```sh
# 从指定 LoopPilot 标签同步 79 个纯运行时文件
node scripts/sync-upstream.mjs --repo ../LoopPilot --ref v1.3.2

# 运行零依赖 Node 单元测试
npm test
```

## 兼容性说明

DeepSeek Harness 当前处于开发者预览阶段（`0.3.x`，Node `>=22`）。本插件已对齐 `@deepseek-ai/dsh@0.3.0-rc.4` 运行时契约（包含 `stop-evidence` 注入消息通过真实 `dsh-session` `checkSessionLog()` 校验且使用独立 producer source kind `'looppilot-stop-evidence'`，以及 `goal-bridge` 实时读取 `ctx.goals.get(agent)` 投影）。

> **关于 `@deepseek-ai/dsh-repeat-tool-reminder` 的说明：** `dsh-base`（`0.3.0-rc.4`）已内置 `@deepseek-ai/dsh-repeat-tool-reminder`（在连续第 3/5/8 次相同调用时发出温和提醒）。LoopPilot 的 `repeat-failure` 守卫专注追踪连续**失败**调用（默认阈值 `2`），并在 `strict` 模式下支持硬拒绝。如需避免重复提示，可将 `repeatFailureMode` 设为 `'strict'`（仅在连续失败时硬拦截）或 `'off'`（完全交由 DSH 内置提醒）。

## 许可证

[MIT](LICENSE)。
