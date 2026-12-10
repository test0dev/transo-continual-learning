---
description: "为 Transo 提供工作区学习、自动化控制、审计历史和原生轨迹收据。"
kind: "package-bundle"
---

# Transo 持续学习

[English](README.md) | 中文

## 概述

面向 Transo Desktop 和显式配置的 Harness Web profile。插件按工作区累计不同聊天中成功完成的直接用户回合，使用所选模型提取长期偏好与工作区事实，只更新 `AGENTS.local.md` 中自己的管理区块，保留区块之外的用户内容。

## 目录

- [使用此包](#use-this-package)
- [持久化与审计](#persistence-and-audit)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

<a id="use-this-package"></a>
## 使用此包

Desktop 通过 Transo 插件注册表内置此私有包。把仓库放在 Harness 工作区的 `packages/biotech/transo-continual-learning`，执行 `pnpm install` 和宿主产物构建，再运行 `pnpm --filter @deepseek-ai/dsh-transo-continual-learning run build`。此包本身是 bundle；将包名加入 Web profile 的 bundles，或显式传入其 `cordis.patch.yml`，均从同一包挂载 Host 服务和浏览器界面。

持续学习面板提供工作区切换、开关、可折叠 OR 规则设置以及双标签页：**审计日志**（按次分组的后台总结记录、状态筛选与按原聊天权限解析的脱敏来源片段）和**当前记忆**（`AGENTS.local.md` 托管区块当前生效的偏好、事实与 Markdown 原文）。默认阈值为累计 10 轮用户对话**或**间隔 120 分钟（在存在待处理对话时，于每次直接用户回合结束时求值）。部署配置提供 `minTurns`、`minMinutes`、`maxInputBytes`、`maxOutputTokens` 和 `timeoutMs`。工作区设置按配置版本保存；关闭开关会取消工作并清空待学习输入。

文件访问遵守现有文件系统与沙箱策略。管理标记无效、文件冲突、权限拒绝、取消或模型失败时保留未消费回合；失败状态在工作区界面显示。卸载先取消并等待后台工作，再关闭存储。

<a id="persistence-and-audit"></a>
## 持久化与审计

工作区设置和计数保存在 `continual_learning` SQLite domain。会话记录采用 `plugin:transo-continual-learning/request`、`start`、`end` 和 `memory-change`，属于可忽略的插件记录，不扩展正式 Session 事件表。读取前校验持久化 JSON。轨迹显示学习生命周期；审计日志显示新增条目、模型路由和按原聊天权限解析的来源片段。来源消息留在原聊天，不复制到触发聊天的日志。

`LICENSE` 为本包许可；`LICENSE.cursor` 保留所改编记忆规则的许可。


## Model Experience

### 辅助学习请求

#### What the model sees

每批输入发起独立、受限且无工具的辅助模型调用。分发前记录系统指令、实际模型配置、已有记忆和脱敏来源引用。模型输出须引用给定消息编号。后台工作不向主聊天添加消息；正常 agent-instructions 插件在下一次请求读取更新后的 `AGENTS.local.md`。

#### Token effect

辅助调用单独消耗 token，输入和输出分别受 `maxInputBytes` 与 `maxOutputTokens` 限制。更新后的工作区记忆通过正常指令加载器消耗 token。

#### KV Cache effect

辅助调用使用独立历史，不重写主聊天既有历史。主聊天之后可见的记忆更新由指令加载器负责。

## Known Limitations and Deferred Work

- 插件记录采用实验性保留语义，会话格式迁移可能丢弃这些记录。来源聊天缺失或不可访问时，审计详情显示不可用。此包不导入旧版内置实现的历史记录；构建和测试依赖所属 Harness 工作区，不能作为独立应用启动。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作记录</summary>

无。

</details>
