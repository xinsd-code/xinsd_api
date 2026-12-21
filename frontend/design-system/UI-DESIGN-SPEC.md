# Forge · UI 设计方案说明书 v2.1

> **这是一份设计方案说明书，面向设计与评审**，不是给某个工程师照着替换的操作单。
> 代号：**Forge 2.1「收敛 + 去 AI 味」**。
> 权威来源：`/Users/xinsd/Documents/ths_workspace/xinsd-api/.impeccable.md`（专业、冷静、可信 · 工作台属性 · 避免花哨装饰与过强动效 · 克制而稳定 · 默认浅色）。
> 配套原型：`before-after.html`（现状 vs 落地后，左右并排）；待办索引：`tokens.css`、`prototype.html`、`charts.html`。
>
> **【零改动声明】本方案不改动 `src/` 下任何一行代码。** `src/` 的零改动由 `design-system/verify-no-code-change.sh` 校验（比对 `baseline-src.sha256`）。落地属后续独立阶段，不在本次范围。

---

## 0. 文档边界

1. **不改 `src/` 任何代码**：本文与配套原型均为新增产物；零改动由 `design-system/verify-no-code-change.sh` 校验。
2. **不重新定义设计方向**：方向已定稿；本文的任务是说明"取值是什么、为什么这么取、与现状差在哪、评审要拍板什么"。
3. **交互体验不在本文范围**：焦点/键盘/状态机/主链路等由 `UX-INTERACTION-SPEC.md` 负责；本文只覆盖**视觉**（色彩、排印、尺度、层级、动效、组件外观）。两者在交界处（焦点环视觉、状态徽章、空态结构）保持一致。
4. 数字与结论基于对 `src/` 的**实际阅读与实测**；标记【确证】【高可信】【未证实】。

---

## 1. 与现状的视觉差异说明（**改动动机，评审重点**）

现状并非"执行粗糙"，而是**没有一套统一的视觉语言**：几套并行体系各写各的。以下逐条把"读起来不对"讲成评审能理解的动机。

### 1.1 为什么颜色让用户"判断不了能不能点"【确证】

现状同时存在**至少五种"蓝/主色"**：

| 出处 | 色值 | 被当作 |
|---|---|---|
| `globals.css:6` `--color-primary` | `#0f172a`（近黑）| 按钮底 + 文字 + 描边，一值三用 |
| `globals.css:7` `--color-primary-accent` | `#3b82f6`（blue-500）| 强调前缀 / 链接 |
| `globals.css:10` `--color-accent` | `#10b981`（绿）| 开关 / 状态点 |
| 组件裸 hex | `#2563eb`（blue-600）| 链接（`db-api-editor` ×8、`nl2data` ×5…）|
| 组件裸 hex | `#1d4ed8`（blue-700）| 强调文字（`db-api-editor` **×12**）|
| 组件裸 hex | `#6366f1/#4f46e5/#4338ca`（靛蓝）| 强调（`orchestration` ~20 处）|

**后果**：同一个"强调 / 可点击"信号，在不同页面是 5 个肉眼可辨的蓝色；而号称"主色"的近黑又同时被当作"可点填充"。于是**颜色不再传达"可交互性"**——用户失去了最基础的视觉线索。
**处置**：品牌色收敛为**钢蓝**单一色族，且**只保留四个合法出口**（链接 / 当前选中 / 焦点环 / 文字级强调）；其余一切彩色填充一律去掉。

### 1.2 为什么"卡片阴影 + 大圆角"读起来像通用 SaaS【确证】

- 圆角实测 **16 种裸值**（2/3/4/5/6/7/8/9/10/12/14/16/18/20/24/28px）；卡片 `--radius-xl: 16px`、按钮 `--radius-md: 8px`。
- 卡片 `box-shadow: var(--shadow-sm)`；全站**硬编码阴影 105 处**。
- `--color-bg` 与 `--color-bg-card` 同为 `#ffffff`（`globals.css:23,25`）→ **画布与卡片同色**，空间层级只能靠一条 1px 线硬撑。

**"大圆角 + 柔和阴影 + 万物皆卡片"是 AI 生成界面最高频的组合，也是层级表达最偷懒的方式。** 更根本的是：因为画布与卡片同色，阴影被迫承担本该由明度差承担的层级职责。基础设施工具应当"精确"，不是"柔和"。
**处置**：圆角收紧到 2/3/4/6/8px；卡片去阴影；画布 `--surface-canvas #F6F8FA` 与卡片 `#FFFFFF` 拉开明度差，层级交由"明度差 + 1px 描边"表达。

### 1.3 为什么 Plus Jakarta Sans 是"AI 信号"【确证】

`globals.css:2` 仍在 `@import` Google Fonts 的 Plus Jakarta Sans 与 JetBrains Mono。全球 AI 生成界面高度趋同于两款字体（Inter / Plus Jakarta Sans），这是最典型的"生成"痕迹。对**本地内网工具**，它还额外付出**外网请求 + FOUT 闪烁**的代价。
**处置**：改用系统字体栈（`system-ui` → PingFang SC → 微软雅黑）。一项改动同时消掉最刺眼的 AI 信号并解决内网字体加载。

### 1.4 为什么把拉丁排印规范套到中文上不成立【确证】

全站 `text-transform: uppercase` **55 处 / 17 文件**（含 `layout.tsx:26` 的 `API STUDIO`、`Sidebar.tsx:68/88` 的分组标题）。全大写 + 字距堆叠是拉丁文字规范，套到中文标签上只会显得生硬。另有中文正文 `letter-spacing: -0.011em`（`globals.css:83`）——**负字距为拉丁字形设计，用在中文上只会挤压笔画**。
**处置**：去掉全大写与字距堆叠；小标签改 11px / 500 字重 / 中性色；中文正文 `letter-spacing: 0`，负字距仅允许用于纯拉丁展示字号。

### 1.5 为什么动效与统计卡有"廉价感 / 模板感"【确证】

- **悬停位移** `transform: translateY(-1px/-2px)` 约 **15 处**（按钮、卡片、列表项）。
- **回弹缓动** `--ease-spring`（历史上）。
- **四张等宽统计卡 + 32px 巨大数字**（`.stat-card-value: 32px/800`）——"英雄指标"是模板化仪表盘的标志，信息密度反而低。

**处置**：删除悬停位移；改用 `ease-out-quart` / `ease-out-expo`，时长压缩到 120/180/260ms；统计卡改为**数据带**（上下细线的横向数据条，数字降为等宽 16px）。

### 1.6 为什么开关开启态用绿色会让状态语义失效【确证】

绿色在现状里同时表示"强调 / 成功 / 已启用"：`--color-accent: #10b981` 与 `--color-success: #10b981` 是**同一个值**。后果：接口开关"开启"看起来像一个"成功"提示；在同时展示成功徽章的列表里，两者视觉无法区分。
更细一层，现状存在**两套开关实现**：
- `globals.css:539-540`：`.status-toggle.active { background: var(--color-accent) }` → **绿**；
- `scheduled-tasks/page.module.css:644-646`：`.switchControl input:checked { background: var(--color-primary) }` → **近黑**。

同一"开启"语义，两个页面两种颜色。
**处置**：开关开启态统一改用品牌色（= 可交互状态）；绿色回收给 `--success` 独占。

### 1.7 为什么代码面与配置表单"分不开"【确证】

现状的代码展示（`components/QueryResultDrawer.module.css:161` `.codeBlock`）是**浅底单色**：`background: var(--color-bg-subtle)`(#f8fafc) + `color: var(--color-text-secondary)`(#475569)，无语法着色。它和白底配置表单几乎同貌，用户无法"一眼分清这是代码还是表单"。
**处置**：代码面明暗主题下**恒为深底** `--code-bg #0C1016`，配一套深底专用语法色（与 VS Code / Postman 心智一致）。

### 1.8 为什么 `--color-text-muted` 用在表头/说明/计数上是真实缺陷【确证】

`--color-text-muted: #94a3b8` 对 `#f8fafc` 仅 **2.72:1**，却承载表头、分组计数、说明文案等**大量信息性文本**（全站 **242 处**使用）。这违反 WCAG 1.4.3。
**处置**：拆成两档——`--text-tertiary`（`#5D666F`，5.86:1，承载信息）与 `--text-disabled`（`#94a3b8`，仅禁用态，标准豁免）。

> **一句话总结差异**：现状是"并行体系 → 颜色通胀、层级偷懒、AI 味满屏"；v2.1 是"一套令牌 + 颜色克制 + 层级精确"。

---

## 2. 设计方向与关键决策

> 把界面从「通用 SaaS / AI 产品观感」收敛为「**冷静、可信的开发者工作台**」——
> **颜色只做信号，层级只靠描边与明度，动效只解释因果。**

| # | 决策 | 一句话理由 |
|---|---|---|
| D1 | 主按钮用**墨色实底**，不是品牌色实底 | 整屏品牌色填充会立刻把界面读成营销页 |
| D2 | 品牌色是**钢蓝**（chroma 0.105，非高饱和靛蓝）| 高饱和靛蓝 = 通用 AI 配色签名 |
| D3 | 字体改**系统字体栈**，移除 Google Fonts | 内网工具不该为拉丁字体付外网请求 + FOUT |
| D4 | 字号收敛 **7 档**、字重 **3 档** | 12/13/14/15px 挤在一起 → 层次浑浊，不是层次 |
| D5 | 圆角收敛 **2/3/4/6/8px**；卡片**一律不用阴影** | "圆角 + 柔和阴影"是 AI 界面最高频组合 |
| D6 | 移除悬停位移与回弹缓动 | 无意义的"廉价愉悦感" |
| D7 | 代码面在明暗主题下**恒为深底** | 与 VS Code / Postman 心智一致，"这是代码"一眼可分 |
| D8 | 中性灰阶带品牌色相（hue 252）| 让灰与蓝同源，而非两套互不相干的色系 |

---

## 3. 视觉体系 · 色彩

### 3.1 三层结构
```
Primitive（原始色阶，不含业务假设）
   forge-ink-0…950（中性 hue 252）· forge-brand-50…700（钢蓝）· success/warning/danger/info · method-*
Semantic（语义别名，组件唯一可用层，切主题只改这层）
   brand / surface-* / text-* / border-* / success* / warning* / danger* / info* / focus-ring
Component（组件级尺寸与组合）
   control-* / row-* / layout-* / focus-ring-shadow / z-*
```
**纪律**：组件只引用 Semantic 与 Component 层；禁止硬编码，禁止直接引用 Primitive。

### 3.2 中性灰阶（带品牌色相）

| 令牌 | OKLCH | HEX | 对白对比 | 用途 |
|---|---|---|---|---|
| `--forge-ink-0` | 100% / 0 / 252 | `#FFFFFF` | — | 卡片/表面 |
| `--forge-ink-50` | 97.8% / 0.004 | `#F6F8FA` | 1.05:1 | 画布底 |
| `--forge-ink-100` | 96.0% / 0.006 | `#EFF2F6` | — | 内嵌底 |
| `--forge-ink-150` | 93.6% / 0.008 | `#E6EAEF` | 1.21:1 | 分隔线 |
| `--forge-ink-200` | 90.4% / 0.010 | `#DBE0E6` | 1.33:1 | 卡片轮廓 |
| `--forge-ink-300` | 84.0% / 0.012 | `#C5CBD2` | 1.63:1 | 面板/次级按钮边 |
| `--forge-ink-400` | 64.0% / 0.014 | `#868D95` | 3.36:1 | 输入框轮廓 ✓ 达 3:1 |
| `--forge-ink-500` | 50.5% / 0.018 | `#5D666F` | 5.86:1 | 辅助文字 |
| `--forge-ink-600` | 41.0% / 0.018 | `#434B54` | 8.81:1 | 次要文字 |
| `--forge-ink-900` | 21.5% / 0.014 | `#151A20` | 17.51:1 | 主文字 / 主按钮底 |
| `--forge-ink-950` | 15.5% / 0.012 | `#090D11` | — | 深色字 |

**理由**：灰阶固定 hue 252、chroma 由 0.004 递增到 0.018，让"灰"与"蓝"同源。

### 3.3 品牌色（钢蓝）
`--brand`（明色）= `--forge-brand-600` = **`#255487`**，对白 **7.76:1**；chroma 峰值 0.105，约通用靛蓝的一半 → 读起来是"基础设施"，不是"SaaS"。
**四个合法出口**：① 链接 ② 当前选中（浅底 + 左侧竖条）③ 焦点环 ④ 文字级强调。

### 3.4 主操作色（**不是**品牌色）
`--control-primary-bg`（明色）= `--forge-ink-900 #151A20`，对白 17.5:1。**全案最重要的视觉决策**：整屏品牌色填充会立刻把界面读成营销页；墨色实底 + 品牌色只在文字级出现，才符合"冷静、可信"。深色主题反向为"亮墨实底 + 深字"。

### 3.5 状态色（降饱和一档，不"喊叫"）

| 语义 | 文字色（明色）| 对比 | 浅底 |
|---|---|---|---|
| success | `#186B45` | 6.49:1 | `--success-subtle` |
| warning | `#8A560C` | 6.15:1 | `--warning-subtle` |
| danger | `#A82D2E` | 6.81:1 | `--danger-subtle` |
| info | `#185C7D` | 7.32:1 | `--info-subtle` |

**原则：颜色是信号，不是装饰。** 状态不单独依赖颜色（见 §6.5）。

### 3.6 明暗双主题
`<html data-theme="light|dark">`。深色不是反转，三处必须重取值：品牌色提亮为 `--forge-brand-400 #6C99CB`；主按钮改亮墨实底 + 深字；表面越靠上层越**亮**（因为深色下无法靠"更白"表达抬升）。阴影降到最低，层级靠明度差 + 描边。

### 3.7 色彩约束（硬）
- 一个视图内彩色元素越少越好；类型/来源类徽章一律中性化。
- HTTP 方法色统一降到中饱和，不与状态色抢位。
- 品牌色**不得**用于任何按钮/开关/进度条的实底填充。

---

## 4. 视觉体系 · 字体与排印

### 4.1 字体族
```
--font-sans: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI',
             'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei',
             'Noto Sans CJK SC', sans-serif;
--font-mono: ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace;
```
**理由**：去掉外链、去掉 FOUT、去掉 AI 味；中文由 PingFang / 雅黑 承担，字形已足够紧。

### 4.2 字号阶梯（7 档）

| 令牌 | 值 | 用途 |
|---|---|---|
| `--text-2xs` | 11px | 徽章、极密标签 |
| `--text-xs` | 12px | 表头、元信息、行内标签 |
| `--text-md` | 14px | 界面正文（默认）|
| `--text-lg` | 16px | 面板标题 |
| `--text-xl` | 20px | 区块标题 |
| `--text-2xl` | 26px | 页面主标题 |
| `--text-3xl` | 34px | 仅少量大数字，克制使用 |

**理由**：v2.0 的 11 档里 12/13/14/15 挤在一起，产生的是"浑浊层次"而非层次。

### 4.3 字重（3 档）
`400` / `500` / `600`。`--font-weight-bold` 别名指向 600；700 仅用于少量大号数字。

### 4.4 行高与字距
- 行高：tight 1.25 / snug 1.4 / normal 1.5 / relaxed 1.7。
- 字距：**中文正文 0**；中文小字号 `0.01em`；全大写小标签 `0.06em`（**仅拉丁**）；负字距只给纯拉丁展示字号。

---

## 5. 视觉体系 · 尺度 / 层级 / 动效

### 5.1 间距（4px 基准，13 档）
`--space-1…12` = 2/4/6/8/12/16/20/24/32/40/48/64px。现状实测 **32 种**游离取值（含 1.5/2.5/9/11/13/33px），无栅格约束。

### 5.2 圆角（6 档）
**2 / 3 / 4 / 6 / 8 / 9999px**。徽章 2px、按钮输入 4px、卡片 6px、弹窗 8px。**理由**：精确优于柔和。

### 5.3 阴影（只给真浮层）
`none` / `ring`（1px 环）/ `popover` / `modal`。**卡片一律 `none`**；层级只靠底色明度差 + 1px 描边。

### 5.4 层级（9 档语义）
`base 0` → `sticky 100` → `drawer 300` → `overlay 400` → `modal 500` → `popover 600` → `toast 700` → `tooltip 800` → `command 900`。现状实测 **27 种** z-index，含 `9999/10000/10001`（补丁痕迹）。

### 5.5 动效
时长 `60/120/180/260ms`；曲线 `ease-out-quart` / `ease-out-expo` / `ease-in-out`。**移除回弹**；动效只解释因果；全局响应 `prefers-reduced-motion`。

---

## 6. 组件视觉规范

### 6.1 按钮
| 变体 | 底 | 字 | 描边 | 悬停 |
|---|---|---|---|---|
| primary | `--control-primary-bg` 墨色 | `--control-primary-fg` | 同底 | 只换底色，**无位移/无新阴影** |
| secondary | `--surface-default` | `--text-primary` | `--border-default` | 底→`--surface-hover`，边→`--border-strong` |
| ghost | 透明 | `--text-secondary` | — | 底→`--surface-hover` |
| danger | `--danger` | `--text-on-brand` | 同底 | — |
- 高度：`xs 20 / sm 24 / md 28 / lg 32 / xl 40px`；圆角 4px（sm 3px）。
- 硬约束：一视图**最多一个** primary；破坏性动作不得与 primary 相邻（间隔 ≥ 8px）。

### 6.2 表单
- 控件高 `--control-height-lg`（32px），触屏升 `--control-touch-min`（44px）。
- 输入框描边 `--border-field`（`#868D95`，**3.36:1，真达非文本 3:1**）；聚焦由 `--focus-ring-shadow` 补足（2px 焦点环 + 1px 偏移）。
- 校验错误与帮助文案**共用同一位置**，切换不引起布局跳动。

### 6.3 表格
- 语义 `<table>` + `<th scope>`。
- 表头：底 `--surface-inset`、字 12px/500 `--text-tertiary`（5.86:1）、**无大写**、下边 `--border-hairline`。
- 数据行：`--row-height-relaxed`（38px），边 `--border-hairline`；悬停 `--surface-hover`。
- 数字列：`font-variant-numeric: tabular-nums` + `var(--font-mono)`。

### 6.4 列表项与选中态
- 选中态 = **三重编码**：`--surface-selected` 浅底 + 左侧 2px 品牌竖条 + 图标染色（**不依赖单一颜色**）。
- 悬停只做底色变化，无位移。
- 行内次要操作默认低对比度，悬停提升。

### 6.5 徽章 / 标签 / 状态
- 品牌色徽章**降级为中性 tag**；计数/类型型徽章去色。
- **彩色徽章只保留真正的状态机**，且每个状态**同时带文字或形状**，不只靠颜色。
- HTTP 方法徽章保留字母（GET/POST…），配色走 `--forge-method-*`。

### 6.6 开关
30 × 17px；开启 = `--brand`（钢蓝），关闭 = `--border-strong`；滑块 `ease-out-quart`，无回弹。

### 6.7 空态
固定结构：**图标容器 + 一句话（标题） + 一个动作**（可选一行说明）。图标 48px 方形容器（`--surface-sunken` + hairline），标题 16px/600，说明 `--text-tertiary`；**不用虚线描边、不用渐变底**。加载态用**骨架屏**替代逐项入场动画。完整规格与两种空态的差异见 §6.12。

### 6.8 代码面
代码块底 `--code-bg`（**明暗主题下恒为深底**），字 `--code-fg`；语法色一套深底值（注释 5.26:1）。行内 `code` 用浅底（`--surface-sunken`），不套深底。

### 6.9 浮层阶梯
| 通道 | 组件 | 遮罩 | 适用 |
|---|---|---|---|
| 内联 | `.banner` | 无 | 页面级说明、规则提示 |
| 轻提示 | `.toast` | 无 | 操作结果反馈（浮层卡片 + 图标，**非深色实底**；结构见 §6.12.2，出现时机/时长见交互规范）|
| 抽屉 | `.drawer` | `--surface-scrim` | 详情查看、就地编辑 |
| 模态 | `.modal` | `--surface-overlay` | 破坏性确认、多步流程 |
规则：能内联不轻提示；能抽屉不模态。浮层底一律 `--surface-raised` + 描边 + `--shadow-popover/modal`。

### 6.10 数据带（替代统计卡）
区间指标走**数据带**：上下细线、竖线分隔的横向数据条，直接落在画布上；数字等宽 14–16px，不用"四张等宽卡 + 32px 巨字"。

### 6.11 指标图表（专项，见 `charts.html`）
数据序列只有一个颜色（`--brand`）；颜色不单独承载语义；坐标轴 11px 等宽 + `--text-tertiary`；tooltip 是浮层卡片；每张图提供"数据表"替代。

### 6.12 空态与轻提示的视觉结构（跨页面收敛）

> 现状实测：空态有 **≥9 套不同类名**、轻提示（toast）有 **5 套**（比 `DESIGN-SYSTEM.md` 记录的"5 套空态 / 3 套 toast"更多，属与附录 A.0 同类的数字校正）。本节给出**统一视觉规格**与**收敛映射**，供实现方照做；**行为规则（何时出现、几条、自动消失时长、`role` 取 `status`/`alert`）见 `UX-INTERACTION-SPEC.md`**。

#### 6.12.1 空态 · 三件套规格

固定为「**图标容器 + 一句话（标题）+ 一个动作**」；说明句为可选第二行。**不用虚线描边、不用渐变底、不用大圆角**——那是旧实现（`.emptyState`/`.emptyPage` 用 `dashed` + `linear-gradient` + `radius-xl(16px)`），与"克制"方向冲突。

| 部件 | 规格 |
|---|---|
| 容器 | flex 纵向居中，`text-align:center`；功能容器（页面/面板级）上下 padding `--space-9`(32px)～`--space-10`(40px)；**无描边、无底色** |
| 图标容器 | **48×48px**，`--radius-xl`(8px)，底 `--surface-sunken`，1px 描边 `--border-hairline`；内部图标 20–24px，色 `--text-tertiary` |
| 标题 | `--text-lg`(16px) / 600 / `--text-primary` |
| 说明 | `--text-md`(14px) / `--text-tertiary`，`max-width: 42ch`，行高 normal |
| 动作 | **最多一个**；按钮权重取决于空态类型（见下） |
| 内部间距 | 图标↔标题 `--space-5`(12px)，标题↔说明 `--space-3`(6px)，说明↔动作 `--space-6`(16px) |

**两种空态必须视觉区分**（同屏出现时用户要能分辨"这里本来就没有"与"是筛选筛没了"）：

| | A · **无数据**（首次使用，需引导） | B · **无搜索结果**（筛选/查询后为空） |
|---|---|---|
| 图标 | 48px 图标容器（如上表） | **不放大图标容器**；仅 16–20px 线性图标 inline，或直接省略 |
| 标题 | 建设性语气，16px/600 `--text-primary` | `--text-md`(14px)/500/`--text-secondary`，并**引用筛选词**（"没有匹配 "xxx" 的结果"） |
| 说明 | 指引下一步（可含示例） | 提示如何放宽条件 |
| 动作 | **建设性**：`--secondary`（或唯一 `--primary`）「新建接口」 | **撤销性**：`--ghost` / `--link` 权重更轻「清空筛选」；**不得与 primary 同权重** |
| 容器 | 页面/面板级，padding 32–40px | padding 收敛到 `--space-8`(24px)，不占满，视觉更轻 |

**两个尺寸变体**（同一结构，仅缩放）：页面级（图标 48、标题 16）；**紧凑级**（窄栏/抽屉内：图标容器 40px、标题 14px、说明 12px、padding `--space-8`(24px)）。

#### 6.12.2 轻提示（toast）· 浮层卡片规格

**与 `charts.html` §11.2 第 8 条的 tooltip 规范同源**：`--surface-raised` 底 + 1px `--border-default` 描边 + `--shadow-popover`，**明暗主题通吃，不用深色实底、不用彩色实底**（现状 5 套全是 `--color-primary` / `rgba(15,23,42,.94)` / `rgba(220,38,38,.92)` 实底——在深色主题下会与背景糊在一起）。

| 部件 | 规格 |
|---|---|
| 容器 | `--surface-raised` + 1px `--border-default` + `--radius-lg`(6px) + `--shadow-popover`；`--z-toast` |
| 位置 | 右下角固定，距视口边 `--space-8`(24px) |
| 图标位 | 16–18px 方，语义色（`--success-text`/`--danger-text`/`--info-text`）；**只给图标着色，不整卡着色** |
| 文案 | 标题 `--text-md`(14px)/600/`--text-primary`；说明 `--text-xs`(12px)/`--text-tertiary` |
| 内边距 / 宽度 | padding `--space-5 --space-6`(12×16px)；宽度 min 260px、max 360px |
| 多条堆叠 | 垂直堆叠，间距 `--space-4`(8px)；**最多同时 3 条**（超出策略见交互规范） |
| 动效 | 右侧滑入 / 淡入，`--duration-normal` + `--ease-out-quart`，**无回弹** |

**破坏性操作结果通知**（不自动消失，需"一眼看出这条要处理"）：在通用卡片基础上**只加一处强调**——**左侧 3px `--danger` 竖条** + 图标着 `--danger-text` + 标题用 `--danger-text`；**仅此形态允许整卡带语义色**（通过竖条，不是整卡填充）。其余 toast 一律保持中性卡片。

#### 6.12.3 收敛映射（≥9 空态 / 5 toast → 目标规格）

**空态 → 4 个视觉变体**（A 无数据 / B 无结果 × 页面级 / 紧凑级）：

| 现状类名（出现处） | 目标规格 | 说明 |
|---|---|---|
| `.emptyCenter`（api-client / page / api-forward）| A 或 B | 依是否处于筛选上下文二选一 |
| `.emptyState`（database-instances / model-management / scheduled-tasks / nl2data）| A（页面/面板级）| **去掉 `dashed` 描边 + 渐变底 + 16px 圆角** |
| `.emptyPage`（metrics）| A（页面级）| 同上 |
| `.empty`（official-trace / ai-diagnose / call-history）| A 或 B（容器内）| 对话框内多用紧凑级 |
| `.emptyBlock`（QueryResultDrawer）| A·紧凑级 | 抽屉内 |
| `.emptyStateCompact`（database-instances）| A·紧凑级 | **保留"紧凑"这一真实区别**（窄栏）|
| `.listEmpty` / `.listEmptyText` / `.listEmptyHint`（api-forward）| A | 标题 + hint 两行；hint 用 `--text-tertiary`，**去掉 `opacity:.75`**（不可用透明度降对比）|
| `.researchEmpty`（nl2data）| B | 纯文本无容器，符合"更轻"的 B 形态 |
| `.emptyResult`（official-api）| **B（独立保留）** | 带「清空筛选」撤销动作，是 B 的典型形态 |

**轻提示 → 1 个规格 + 语义**：

| 现状 `.toast`（5 套） | 目标 |
|---|---|
| globals.css / scheduled-tasks / database-instances / metrics / model-management | 合并为**同一个浮层卡片规格**（§6.12.2）。5 套的差异只有位置（bottom 32 vs 28）、内边距（12×20 vs 14×18）、字号（14 vs 13）与实底色的漂移，**无真实语义区别**，全部收敛 |
| 成功/信息 | 中性卡片 + 语义图标色 |
| 错误 | 中性卡片 + `--danger` 图标 + 左侧竖条 |
| 破坏性结果（不自动消失）| 同"错误"卡片形态（强调靠竖条），**不新增第二套样式** |

> 边界：本节只定**视觉结构**；出现时机、条数上限、自动消失时长、`role="status"` vs `role="alert"` 等**行为规则见 `UX-INTERACTION-SPEC.md`**，交界处（图标色、竖条、卡片容器）与本节保持一致。

---

## 7. 界面风格原则（设计评审基准，5 条）

1. **工作流优先**：页面服务于"选择资源 → 发起意图 → 查看结果 → 校验"主链路；视觉让位给信息架构。
2. **颜色是信号，不是装饰**：品牌色只走"链接/选中/焦点/文字强调"四个出口；彩色只留给真正的状态。
3. **层级靠结构，不靠特效**：明度差 + 1px 描边表达层级；阴影只给真浮层；圆角收敛到精确档位。
4. **精确优先于柔和**：小圆角、密行高、等宽数字、克制动效。
5. **中文排印优先**：系统字体栈；中文正文零字距；不把拉丁的全大写/负字距规范套到中文上。

---

## 8. 无障碍视觉验收（仅视觉相关项）

- [ ] 正文三档文字对比度达 AA：主 17.5:1 / 次 8.8:1 / 辅 5.9:1；第四档仅禁用态。
- [ ] 非文本对比度 ≥ 3:1：输入框轮廓 `--border-field` 3.36:1 ✓。
- [ ] 焦点环视觉可见且全局唯一（2px `--focus-ring` + 1px offset）。
- [ ] 状态**不只靠颜色**传达（保留字母 / 圆点 / 文案）。
- [ ] 200% 文本缩放无裁切/重叠；触控目标 ≥ 44×44px。
- [ ] 全局响应 `prefers-reduced-motion`（已内置于 tokens.css）。
- [ ] 代码面注释达 4.5:1（5.26:1 ✓）。
> 键盘可达性、焦点陷阱、`aria-*`、Tab 顺序等属交互范畴，由 `UX-INTERACTION-SPEC.md` 验收。

---

## 9. 视觉风险与取舍（评审要拍板）

| # | 风险 / 取舍 | 观感 | 兜底 |
|---|---|---|---|
| R1 | **主按钮失去品牌色** | 全站从"有色"变"几乎无彩"，主操作不够醒目 | 墨色实底 + 品牌色焦点环/文字强调双出口；若仍偏弱，只给唯一主按钮加 1px `--brand-border` 描边，不填充 |
| R2 | 画布变灰后与卡片对比过弱 | 分不清卡片边界 | 必留 1px `--border-subtle`；明度差 <1.4 时画布降到 `--surface-sunken` |
| R3 | 圆角集体收小显得"硬" | 卡片 16→6、按钮 8→4 | 若评审否决，仅回调 `--radius-*` 五个值，不影响其余 |
| R4 | 去阴影后浮层"浮不起来" | 弹窗/下拉糊在背景里 | 真浮层保留 popover/modal 阴影 + 描边；**只对卡片去阴影** |
| R5 | 状态色降饱和后不够醒目 | 绿/红变暗 | `-text` 档已重算达 AA；徽章保留浅底 + 圆点形状 |
| R6 | 辅助文字二分后大片变深 | 页面"变重" | 以"是否承载信息"为准；纯装饰才留 disabled；逐屏复核 |
| R7 | 钢蓝取代靛蓝降低品牌识别 | 观感更"基础设施" | 内部工具可接受；如需更强品牌感，仅改 `--forge-brand-*` 八个值 |

**最需要拍板的一项 = R1**（主按钮去品牌色）。它是全站观感变化最大、也最易被误判为"倒退"的一项。建议评审前先看 `before-after.html` 对齐共识，再做 dry-run 截图。

---

## 附录 · 给实现方的接口约定（**本次不执行**）

> 本节是设计→实现的交接备忘；执行属后续独立阶段，**本次不改任何代码**。

### A.0 基线复核（证据）与与 `DESIGN-SYSTEM.md` 的数字出入

**已确证的基线【确证】**：
- `tokens.css` **未被 `src/` 任何文件引用**（`rg 'tokens.css' src` 无命中）；无 `data-theme`、无 `localStorage` 主题持久化、无 `prefers-color-scheme`。
- `globals.css` 仍 `@import` Google Fonts（`:2`）；三色并存（`:6-10`）；`--color-bg` 与 `--color-bg-card` 同为 `#ffffff`（`:23,25`）。
- 布局层内联硬编码：`layout.tsx:34` `--color-bg-subtle`、`:43` `--color-accent` 圆点、`:26` 全大写 `API STUDIO`；`Sidebar.tsx:109` `background:'white'`（深色必挂）。
- 开关两套实现：`globals.css:539`（绿） vs `scheduled-tasks/page.module.css:645`（近黑）。

**与 `DESIGN-SYSTEM.md` 的数字出入（请以本表为准）**：

| 指标 | DESIGN-SYSTEM.md | **实测** | 判定 |
|---|---|---|---|
| 硬编码 `#fff`/`#ffffff` | 121 处 / 25 文件 | **142 处 / 23 文件** | doc 少计 21 |
| 裸 hex（globals 之外）| 53 处 / 11 文件 | **445 处 / 24 文件** | doc 少计约 8×（其"53"实为 globals.css 自身）|
| `rgba()`/`rgb()` | 658 处 | **667 处** | 基本准确 |
| `outline: none` | 21 处 | **24 处 / 13 文件** | 少计 3 |
| `:focus-visible` | 4 处 | **5 处 / 4 文件** | 少计 1 |
| z-index 种类 | 27 种 | **27 种** | 准确 |
| `text-transform: uppercase` | 未给数 | **55 处 / 17 文件** | 新增基线 |
| 裸 `border-radius` 种类 | 16 种 | **16 种** | 准确 |

**改动量分布（供参考，非本次任务）**：

| 文件 | 白 literal | 裸 hex | `rgba(` | 裸圆角 | 大写 | 悬停位移 | 硬编码阴影 |
|---|---|---|---|---|---|---|---|
| `components/orchestration.module.css` | 31 | **164** | **154** | 92 | 10 | 10 | **45** |
| `app/scheduled-tasks/page.module.css` | 13 | 43 | 57 | 12 | 2 | 1 | 6 |
| `app/db-api-editor/[id]/page.module.css` | 1 | 24 | **85** | 32 | 3 | 5 | 12 |
| `app/nl2data/page.module.css` | 2 | 20 | 58 | 28 | 5 | 2 | 6 |
| `app/official-api/[id]/detail.module.css` | 14 | 37 | 27 | 18 | 2 | 0 | 2 |
| `app/database-instances/page.module.css` | 2 | 14 | 43 | 0 | 7 | 2 | 4 |

全站合计：白 literal **142**、裸 hex **498**、`rgba(` **667**、大写 **55**、悬停位移 ≈**15**、硬编码阴影 **105**。

### A.1 接入方式
`tokens.css` 通过 `src/app/layout.tsx` 顶部 import（或 `globals.css` 顶部 `@import`）接入，二选一。

### A.2 兼容层原则（先冻结后迁移）
为达成"零视觉回归"，兼容期把旧变量**冻结为旧字面值**，而非直接别名到新语义令牌。原因：旧 `--color-primary`(#0f172a) 被用 **142 次**且角色三合一（填充 41 / 文字 68 / 描边 37），任何单值别名都保不了真；若别名到品牌色，会让 41 处填充（含主按钮）变蓝，违反 D1。
- **可直接别名（近零回归）**：`--color-bg-card→--surface-default`、`--color-bg-elevated→--surface-raised`、`--color-text→--text-primary`、`--color-text-secondary→--text-secondary` 等。
- **必须冻结（否则即视觉变化）**：`--color-primary`、`--color-border`、`--color-bg`、`--color-text-muted`、`--color-border-hover`、`--color-primary-accent`、`--color-accent`、`--radius-*`、`--shadow-*`。

### A.3 建议落地批次（每批可独立回滚）
1. 接入 + 冻结别名（零回归，可当天上线）
2. 白值 → `--surface-*`（明色下近零回归，解锁深色前置）
3. 辅助文字二分（对比度修复）
4. 无障碍（焦点环 / `aria-label`）
5. 描边四层 / 圆角 / 阴影 / 位移 / 大写收敛（有视觉变化，需评审）
6. 品牌色归位 + 状态色降饱和
7. 深色模式开启 + 切换入口
8. `orchestration.module.css` 单列、最后做（工作量与风险双高）

### A.4 先决清理项
`Sidebar.tsx:109` `background:'white'`、`layout.tsx:34/43/26` 三处内联样式与全大写副标。

### A.5 复现用实测命令
```bash
cd frontend/src
rg -o -i '#f{3,6}\b' --glob '*.css' | wc -l                                     # 142
rg -o '#[0-9a-fA-F]{3,8}\b' --glob '*.css' --glob '!**/globals.css' | wc -l      # 445
rg -o 'rgba?\(' --glob '*.css' | wc -l                                          # 667
rg -o 'z-index:\s*[0-9]+' --glob '*.css' | rg -o '[0-9]+$' | sort -n | uniq -c   # 27 种
rg -o 'border-radius:\s*[0-9]+px' --glob '*.css' | rg -o '[0-9]+' | sort -n | uniq -c  # 16 种
rg -o 'text-transform:\s*uppercase' --glob '*.css' | wc -l                      # 55
rg -n 'translateY\(-[0-9]' --glob '*.css' | wc -l                              # ≈15
rg -n 'box-shadow:\s*(0|[0-9])' --glob '*.css' | wc -l                         # 105
rg -o --glob '*.css' -- '--color-primary([^a-zA-Z-]|$)' | wc -l                 # 142（填充41/文字68/描边37）
rg 'data-theme|prefers-color-scheme' src ; rg -n 'tokens.css' src               # 均无命中
```
