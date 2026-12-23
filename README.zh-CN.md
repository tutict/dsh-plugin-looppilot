# dsh-plugin-looppilot

[English](README.md) | 简体中文

> **如果对你的项目有帮助，欢迎介绍我工作！**

**[LoopPilot](https://github.com/tutict/LoopPilot) 的官方 DeepSeek Harness（`dsh`）组合包插件。**

通过 Cordis（`ctx.skills`）把 LoopPilot 的 77 个纯运行时协议文件随包注入 DeepSeek Harness，并附带 **4 个可配置、零入侵的 Cordis 运行时辅助守卫（advisory guardrails）**，将常见执行纪律落到 Agent 生命周期与工具执行流水线中。

- **零构建门槛**：采用纯 ESM JavaScript 交付（无 TypeScript `prepare` 编译步骤，使用 `pnpm >= 10` 直接从 GitHub 安装也无需额外配置 `allowBuilds`）。
- **单一协议真源**：通过 `scripts/sync-upstream.mjs` 从上游 `tutict/LoopPilot` 指定发布标签同步 77 个纯运行时文件并记录 `assets/loop-pilot/upstream-pin.json`（不含上游测试、评估语料与仓库历史文档）。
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
- 通过 `resourceBase` 目录暴露全部 77 个纯运行时文件，供 DSH 按需读取协议宪章与唯一归属地图（`docs/protocol-constitution.md`）、三态宿主能力降级契约（`docs/host-capabilities.md`）、模式/四维风险校准与高风险静态复核、根因诊断与条件式红绿、架构防腐化/ADR、Full Loop 速查与端到端示例。

### 2. 可选 Cordis 运行时辅助守卫

将 `enabled` 设为 `false` 会同时关闭随包 SkillProvider 与全部 4 个运行时守卫。

| 守卫模块 | 挂载的 DSH Cordis 接口 | 核心纪律 | 默认配置 |
| --- | --- | --- | --- |
| **重复失败熔断器** | `tools/result` + `tools/pre-execute` + `ctx.systemPrompt` | 按调用签名追踪连续失败（含非零退出码；跳过基础设施/中断错误；不被无关只读成功清空，仅在同签名成功或产生实质文件改动时重置）；达阈值后注入根因诊断提示，`strict` 模式下拒绝原样重复 | `repeatFailureMode: 'nudge'`，`repeatFailureThreshold: 2` |
| **完工证据守卫** | `tools/result` + `agent/turn-stopping` | 追踪文件改写（`write`/`edit`/`apply_patch`/`str_replace_editor` 非 `view` 与 Shell 写盘命令）并通过 Shell 词法分段识别**通过的**验证命令（不把失败测试、后台未完成任务或 `echo "npm test"` 等引号文本误判为已验证）；未验证时在停机前温和提醒 1 次（每轮上限 1 次） | `stopEvidenceMode: 'nudge'` |
| **高危边界守卫** | `tools/pre-execute` -> `ctx.approval` | 对真实执行的 `git push`、`git reset --hard`、`git clean -f`、`gh release create`、`npm/pnpm publish` 返回 `ask` 交由 DSH 原生审批弹窗（不误拦引号内文本） | `highRiskShellGuard: 'ask'` |
| **原生 Goal 预算协同** | `ctx.goals.get(agent)` + `agent/inbox/claimed` + `session/event` + `ctx.systemPrompt` | 实时读取活跃 Goal 轮次进度（含会话恢复），逼近 `maxGoalRounds` 上限时动态提醒收敛交付、准备 `Budget Stop` 与根 `CHECKPOINT.md` | `goalBudgetBridge: true`，`budgetWarningRemaining: 2` |

> **定位与边界说明：** 本插件定位为**协议分发器 + 运行时辅助守卫层（advisory guardrails）**，而非完整的语义级协议强制引擎。工具事件钩子可以有效兜底原样重试、改后漏测/失败测试放行、高危外发命令与 Goal 轮次逼近上限等高频问题，但无法从语义上判定测试断言是否覆盖全部验收标准或最终报告是否完整包含协议五项——这部分仍依赖模型遵循随包注入的 LoopPilot 协议。

## 同步上游与本地测试

```sh
# 从指定 LoopPilot 标签同步 77 个纯运行时文件
node scripts/sync-upstream.mjs --repo ../LoopPilot --ref v1.4.1

# 运行零依赖 Node 单元测试
npm test
```

## 兼容性说明

DeepSeek Harness 当前处于开发者预览阶段（`0.3.x`，Node `>=22`）。本插件已对齐 `@deepseek-ai/dsh@0.3.0-rc.4` 运行时契约（包含 `stop-evidence` 注入消息通过真实 `dsh-session` `checkSessionLog()` 校验且使用独立 producer source kind `'looppilot-stop-evidence'`，以及 `goal-bridge` 实时读取 `ctx.goals.get(agent)` 投影）。

> **关于 `@deepseek-ai/dsh-repeat-tool-reminder` 的说明：** `dsh-base`（`0.3.0-rc.4`）已内置 `@deepseek-ai/dsh-repeat-tool-reminder`（在连续第 3/5/8 次相同调用时发出温和提醒）。LoopPilot 的 `repeat-failure` 守卫专注追踪连续**失败**调用（默认阈值 `2`），并在 `strict` 模式下支持硬拒绝。如需避免重复提示，可将 `repeatFailureMode` 设为 `'strict'`（仅在连续失败时硬拦截）或 `'off'`（完全交由 DSH 内置提醒）。

## 许可证

[MIT](LICENSE)。
