# Forge · 设计规范系统 v2.1

> 基于 `src/app/globals.css` 与 26 个模块样式文件重建。
> **本次交付未修改 `src/` 下任何文件**，全部产物为新增。
> v2.0 生成日期：2026-10-13 · v2.1 去 AI 味修订：2026-10-14

---

## 0. 交付物索引

| 文件 | 用途 | 状态 |
|---|---|---|
| `design-system/tokens.css` | 设计令牌：Primitive → Semantic → Component 三层，OKLCH 定义，含明暗双主题与基础重置 | v2.1 可直接落地 |
| `design-system/index.html` | 设计规范系统总览：色彩 / 字体 / 间距 / 圆角 / 阴影 / 动效 / 密度 / 组件库 / 无障碍 / 深色模式 / 图标 | 可交互，右上角可切主题 |
| `design-system/prototype.css` | 应用层组件样式（外壳、面板、表格、抽屉、画布节点等），与画板共用 | 可作为实现参照 |
| `design-system/prototype.html` | 9 张高保真原型画板（1440 × 900），支持 50% / 72% / 100% 缩放与主题切换 | v2.1 已重绘 |
| `design-system/charts.css` | **指标图表组件样式**（`mc-` 前缀）：面板 / 分段控件 / 自定义时间范围 / 数据带 / 坐标轴 / 折线 / 柱状 / 双栏（主栏柱 + 副栏失败率）/ tooltip / 空态骨架 | v1.1 调用量图双栏重做 |
| `design-system/charts.html` | **指标图表规范与可交互原型**：QPS 峰值折线图（秒/分/时/日/周/月）+ 调用量双栏图（时/日/周/月/年，上栏总量 / 下栏失败率 / 可选周期对比），含自定义时间传入、两份结构解剖、令牌用量表、接口契约、无障碍规格与四态 | v1.1 调用量图双栏重做 |

打开顺序建议：先看 `prototype.html`（看方向），再看 `index.html`（看规则），最后看本文件的第 4、5 节（看怎么落地）。
指标类页面另看 `charts.html`（图表专项规范）。

---

---

## 0.5 v2.1 去 AI 味修订（本次新增）

v2.0 交付后被判定「AI 味过重」。复盘后确认原因不是执行粗糙，而是**方向偏离了项目根目录
`.impeccable.md` 里早已写明的定位**——那里写的是「专业、冷静、可信 · 工作台属性 ·
避免花哨装饰与过强动效 · 克制而稳定」，而 v2.0 滑向了通用 SaaS / AI 产品的审美。

以下是逐条诊断与处置。每一条都是「把界面交给 AI 生成时会出现的默认解」。

| # | AI 味特征 | 为什么它读起来像 AI | v2.1 的处置 |
|---|---|---|---|
| 1 | 三色渐变方块 logo（indigo-500 → indigo-700 → 橙）+ 单字母 | 「紫蓝渐变 + 暖色点缀 + 圆角方块字标」是最强的 AI 生成签名 | 平面墨色方块 + 等宽字标；副标去掉全大写 |
| 2 | 品牌色 `#4F46E5` 大面积铺满：主按钮实底、开关、徽章、筛选片、进度条、时间线节点 | 高饱和靛蓝是通用 AI 配色；且违反 60-30-10 的「强调色必须稀有」 | 品牌色降饱和为钢蓝 `#255487`（chroma 0.20 → 0.098）；**主按钮改墨色实底**；品牌色只保留「链接 / 当前选中 / 焦点环 / 文字级强调」四个出口 |
| 3 | 四张等宽统计卡 + 30–38px 巨大数字 | 「英雄指标」是模板化仪表盘的标志，信息密度反而低 | 改为**数据带**：一条带上下细线、竖线分隔的横向数据条，直接落在画布上，数字降为等宽 16px |
| 4 | 万物皆卡片 + 统一大圆角 + 通用柔和阴影 | 「圆角 + 柔和阴影」是 AI 生成界面最高频的组合，也是层级表达最偷懒的方式 | 圆角整体收紧到 2/3/4/6/8px；**卡片一律不用阴影**，层级只靠底色明度差 + 1px 描边；阴影从 6 档压到 3 档且只给真浮层 |
| 5 | 悬停位移抬起（`translateY(-1px)` / `translateY(-2px)`） | 无意义的「廉价愉悦感」 | 全部删除。悬停只做颜色与描边变化 |
| 6 | 回弹缓动 `--ease-spring: cubic-bezier(.34,1.42,.64,1)` | 弹性曲线是 AI 生成界面最常见的动效选择 | 移除回弹，改用 `ease-out-quart` / `ease-out-expo`；时长整体压缩一档（140/200/320 → 120/180/260ms） |
| 7 | 字号 11 档，其中 12 / 13 / 14 / 15px 四档挤在一起 | 「有 11 个层级」实际产生的是浑浊层次，不是层级 | 收敛为 **7 档**：11 / 12 / 14 / 16 / 20 / 26 / 34px |
| 8 | Plus Jakarta Sans + Google Fonts `@import` | 引入一个好看的 Google Font 是 AI 生成设计最典型的动作；对本地内网工具还多付外网请求与 FOUT | **移除 Google Fonts**，改用系统字体栈（`system-ui` → PingFang SC → 微软雅黑） |
| 9 | 中文正文用 `letter-spacing: -0.03em` | 负字距是为拉丁字形设计的，用在中文上只会挤压笔画 | 中文正文 `letter-spacing: 0`；负字距仅允许用于纯拉丁展示字号 |
| 10 | 9 屏内 96 个彩色徽章（其中 21 个还是品牌色） | 颜色通胀：当所有东西都有颜色，颜色就不再传达信息 | 品牌色徽章全部降级为中性 `tag`；计数/类型型徽章去色；彩色徽章只保留真正的状态机 |
| 11 | 全大写 + 字距堆叠的小标签（`API STUDIO`、分组标题、表头 `text-transform:uppercase`） | 对中文界面套用拉丁全大写规范，结果既不好看也不成立 | 去掉全大写与 `--tracking-caps` 堆叠；小标签改 11px / 500 字重 / 中性色 |
| 12 | 658 处 `rgba()` 硬编码半透明 | 「Alpha 是设计味道」——大量透明度通常意味着色板没定义完整 | 深色主题的状态底色改为**实色** oklch 取值，不再靠 rgba 叠加在未知底色上 |
| 13 | 彩色数字胶囊到处出现（侧栏计数、分组计数、面板标题计数） | 装饰性颜色的典型堆积 | 全部改为中性小方块，等宽字体 |

### 修订后的关键设计决策

1. **主按钮 = 墨色实底，不是品牌色实底。** 这是本次最重要的单条改动。整屏品牌色填充会立刻把界面读成营销页；墨色实底 + 品牌色只在文字级出现，才符合「冷静、可信」。深色主题下反向为「亮墨实底 + 深字」。
2. **颜色是信号，不是装饰。** 已写入规范第 5 条原则。品牌色的四个合法出口：链接、当前选中、焦点环、少量文字级强调。
3. **字体用系统栈。** 这一项同时消掉了最强的 AI 信号，并解决了内网工具的字体加载问题。
4. **中性色带品牌色相。** 灰阶固定 hue 252、chroma 0.004→0.018 递增，让灰与蓝同源，而不是两套互不相干的色系。
5. **色板改用 OKLCH 定义。** 感知均匀，且能在调整明度时按需降 chroma（高 chroma 配极端明度会显得刺眼）。

### 顺带修掉的三个真实缺陷

修订过程中通过逐个画板渲染核对，发现并修正：

1. **输入框边界对比度不达标**：v2.0 的 `--border-field: #B9C4D2` 对白底仅 1.81:1，我在 v2.0 文档里把它标注为「刻意取舍」并交给焦点环承担。v2.1 直接把它提到 ink-400 `#868D95` —— **3.36:1，真正满足 WCAG 1.4.11**。这条取舍不再需要。
2. **代码块注释色压线**：v2.0 的 `--forge-code-comment` 对代码底仅 4.47:1，微低于 4.5:1。提亮后为 5.26:1。
3. **画布节点端口不可见**：`.node` 上的 `overflow: hidden` 会把定位在节点边界外的端口圆点裁掉。裁切职责下沉到 `.node-head` / `.node-body`。


## 1. 现状诊断（全部基于代码实测，非主观判断）

### 1.1 量化指标

| 指标 | 实测值 | 目标值 | 说明 |
|---|---|---|---|
| 硬编码 `#fff` / `#ffffff` | **121 处，分布在 25 个文件** | 0 | 深色模式无法落地的根因 |
| `rgba()` / `rgb()` 硬编码 | **658 处** | ≤ 令牌内定义 | 半透明色未令牌化 |
| `globals.css` 以外的裸 hex 色值 | **53 处，分布在 11 个文件** | 0 | 绕过令牌体系的旁路 |
| `outline: none` | **21 处，分布在 12 个文件** | 保留，但必须配套焦点环 | 键盘导航失效 |
| `:focus-visible` 规则 | **4 处**（其中 2 处不是焦点指示器） | 1 处全局 + 按需 | 缺口约 17 处 |
| 模块样式中的间距取值种类 | **32 种**（含 1.5px / 2.5px / 9px / 11px / 13px / 33px 等） | 13 档（4px 基准） | 无栅格约束 |
| 模块样式中的裸 `border-radius` 取值 | **16 种**（2,3,4,5,6,7,8,9,10,12,14,16,18,20,24,28px） | 6 档 | 圆角无节制 |
| `z-index` 不同取值 | **27 种**，含 `9999` / `10000` / `10001` | 9 档语义层级 | 浮层遮挡不可预测 |
| 模块样式文件 | 26 个（另有 `globals.css` 1105 行） | — | 其中 `orchestration.module.css` 单文件超 2200 行 |

### 1.2 逐项问题与代码证据

#### 问题 1 — 品牌色三色并存，语义失效

`globals.css:6-10` 定义了三套互相打架的"主色"：

```css
--color-primary: #0f172a;         /* 近黑，实际用在 .btn-primary 背景 */
--color-primary-accent: #3b82f6;  /* 蓝，用在 .apiItemPath 的 /mock 前缀 */
--color-accent: #10b981;          /* 绿，用在 .status-toggle.active */
```

与此同时，组件样式里又绕开令牌直接写第三、第四种蓝：

```css
/* page.module.css:71 */  background: rgba(37, 99, 235, 0.06);   /* blue-600 */
/* globals.css:1012 */    background: rgba(37, 99, 235, 0.08);
/* globals.css:1003 */    background: rgba(37, 99, 235, 0.04);
```

`blue-600 (#2563eb)` 与 `--color-primary-accent` 的 `blue-500 (#3b82f6)` 是两个不同色值，同屏出现时肉眼可辨。**后果**：用户无法从颜色推断"这个能不能点"。

**整改**：统一为 Forge Indigo 单一色族（`--brand` = `#4F46E5`），近黑降级为纯文本色 `--text-primary`，不再承担品牌语义。

#### 问题 2 — 绿色同时表示强调、成功、已启用

`--color-accent: #10b981` 与 `--color-success: #10b981` 是同一个值。而 `globals.css:539-541`：

```css
.status-toggle.active { background: var(--color-accent); }
```

**后果**：接口开关"开启"看起来像一个"成功"提示；在同时展示成功徽章的列表里，两者视觉无法区分。

**整改**：开关的开启态改用 `--brand`（品牌色 = 可交互状态）；绿色回收给 `--success` 独占。

#### 问题 3 — 卡片与画布同为纯白，层级只能靠描边硬撑

```css
--color-bg: #ffffff;       /* 应用底色 */
--color-bg-card: #ffffff;  /* 卡片底色 */
```

两者相同。整站的空间层级实际由 `--color-border: #e2e8f0` 一条 1px 线承担。

**整改**：`--surface-canvas` = `#F6F8FB`，卡片保持 `#FFFFFF`，让"层级"由明度差表达，描边退为辅助。

#### 问题 4 — 辅助文字对比度不达标（WCAG AA 失败）

```css
--color-text-muted: #94a3b8;  /* globals.css:35 */
--color-bg-subtle:  #f8fafc;  /* globals.css:24 */
```

`#94A3B8` 对 `#F8FAFC` 的对比度为 **2.72:1**，低于正文所需的 4.5:1。而这个色值被用于表头、分组计数、说明文案、依赖面板细节等**大量承载信息的文本**（`globals.css:361`、`globals.css:1036`、`page.module.css:120` 等）。

**整改**：拆成两档——`--text-tertiary` = `#64748B`（4.76:1，承载信息）与 `--text-disabled` = `#94A3B8`（仅禁用态，对比度标准豁免）。

#### 问题 5 — 焦点指示器全面缺失

全站 21 处 `outline: none`，但只有 4 处 `:focus-visible`，且其中两处并非焦点指示器：

```
components/orchestration.module.css:1934     .nodeConfigDrawer:focus-visible       ← 是
app/scheduled-tasks/page.module.css:374      .formTabs button:focus-visible        ← 是
app/database-instances/metrics/page.module.css:697  .metricFieldHint:focus-visible .metricFieldTooltip  ← 显示提示气泡，不是焦点环
app/scheduled-tasks/page.module.css:653      .switchControl input:focus-visible    ← 需核验是否为焦点环
```

涉及文件：`globals.css`(3)、`orchestration.module.css`(5)、`api-forward/page.module.css`(4)、`official-api/call-history-dialog.module.css`(2)、`db-api-editor/[id]/page.module.css`(2)、`publish-dialog`、`stream-config-editor`、`nl2data`、`database-instances`、`official-trace/ai-diagnose-dialog` 各 1 处。

**后果**：这个产品的用户是开发者，键盘操作占比高于普通 C 端产品。当前状态等于把键盘用户排除在外，WCAG 2.4.7 不达标。

**整改**：`tokens.css` 中定义全局唯一的 `:focus-visible`，组件级只允许通过 `--focus-ring-shadow` 组合覆盖，不再单独写 `outline`。

#### 问题 6 — 间距与圆角无尺度

`padding` / `margin` / `gap` 中出现了 **32 种不同数值**：`1.5px 2.5px 3px 5px 7px 9px 11px 13px 14px 18px 22px 26px 28px 33px 44px 120px …`

`border-radius` 出现 **16 种裸值**：`2px 3px 4px 5px 6px 7px 8px 9px 10px 12px 14px 16px 18px 20px 24px 28px`，而 `globals.css` 里已经定义了 6 档圆角变量——**变量体系存在，但组件没在用**。

**整改**：13 档间距 + 6 档圆角，全部走令牌。

#### 问题 7 — `z-index` 无层级体系

实测到的取值：`1 2 3 5 6 8 10 15 20 30 50 55 100 170 180 200 220 230 240 250 300 600 700 1000 1001 9999 10000 10001`（27 种）。

`9999 / 10000 / 10001` 说明历史上出现过"浮层被遮挡 → 加个更大的数"的补丁式修法。

**整改**：9 档语义层级（`--z-sticky` ~ `--z-command`），禁止在组件内写数字。

#### 问题 8 — 空态 / 加载态 / 提示语无统一规范

同类语义在 5 个以上文件里各写一遍：

| 语义 | 散落位置 |
|---|---|
| 空态 | `.emptyCenter`(page)、`.emptyState`(scheduled-tasks)、`.listEmpty`(api-forward)、`.researchEmpty`(nl2data)、`.emptyStateCompact`(database-instances) |
| 加载 | 各页各自写 `@keyframes spin`（`page.tsx:254` 甚至用 `<style dangerouslySetInnerHTML>` 注入关键帧） |
| 错误提示 | `.error`、`.errorText`、`.errorBanner`、`.dep-error`、`ErrorDialog`、`.inlineNotice` |
| 轻提示 | `.toast`(globals) + `.toast`(scheduled-tasks) + `.toast`(database-instances) 三套实现 |

**整改**：四类空态固定结构（图标 + 一句话 + 一个动作），骨架屏替代逐项入场动画，轻提示统一为浮层卡片。

---

## 2. 设计方向

**代号：Forge 2.0 ——「收敛」**

不改产品性格，只把已经存在的四套并行体系收敛成一套。

| 维度 | 现状 | 2.0 |
|---|---|---|
| 品牌色 | 近黑 + 两种蓝 + 绿，四路并存 | Forge Indigo 单一色族 `#4F46E5` |
| 中性格 | slate，卡片与画布同色 | Ink 冷灰阶，画布 `#F6F8FB` / 卡片 `#FFFFFF` |
| 状态语义 | 绿同时表示强调 / 成功 / 启用 | 品牌=可交互，绿=成功，橙=警示，红=危险，天蓝=信息，一色一义 |
| 描边 | 1 个 `--color-border` 兼三职 | hairline / subtle / default / field 四层 |
| 主题 | 仅浅色，121 处硬编码白 | 明暗双主题，令牌驱动 |
| 焦点 | 21 处 `outline:none` | 全局唯一 `:focus-visible` |
| 间距 | 32 种游离值 | 13 档（4px 基准） |
| 圆角 | 16 种裸值 | 6 档语义圆角 |
| 层级 | 27 种 z-index 含 9999 | 9 档语义层级 |
| 代码面 | 白底彩字（对比不足） | **明暗主题下恒为深底** + 深底专用语法色 |

---

## 3. 设计令牌体系

三层结构，纪律是：**组件只引用 Semantic 与 Component 层，禁止直接引用 Primitive，禁止硬编码**。

```
LAYER 1 · Primitive      原始色阶与刻度，不含业务假设
  forge-indigo-50 … 950 / forge-ink-0 … 950 / emerald / amber / rose / sky / ember
  space-0 … 13 / font-size-2xs … 5xl / radius-xs … full / duration / ease / z-*

LAYER 2 · Semantic       语义别名，组件唯一可用层，切主题时只有这层变化
  brand / brand-hover / brand-subtle / brand-text
  surface-canvas / default / raised / sunken / inset / hover / selected
  text-primary / secondary / tertiary / disabled / inverse
  border-hairline / subtle / default / field / strong
  success / warning / danger / info（各含 -text / -subtle / -border / -solid）
  focus-ring

LAYER 3 · Component      组件级尺寸与组合
  control-height-xs … xl / control-touch-min
  row-height-compact / default / relaxed
  layout-sidebar-width / list-pane-width / inspector-width / drawer-width-*
  focus-ring-shadow
```

完整的对比度实测值见 `index.html` 第 02 节的无障碍对照表。

### 深色主题的关键调整

深色主题不是把浅色反转，有三处必须重取值：

| 令牌 | 浅色 | 深色 | 原因 |
|---|---|---|---|
| `--brand` | indigo-600 `#4F46E5` | indigo-400 `#818CF8` | indigo-500 + 深标签 = 4.43:1，indigo-500 + 白标签 = 4.47:1，两者都擦在 AA 线下方；indigo-400 + ink-950 = **6.64:1**，同时相对画布仍有 6.38:1 的图形对比度 |
| `--text-on-brand` | `#FFFFFF` | ink-950 `#070C16` | 品牌填充提亮后，标签必须转为深色 |
| `--brand-text` | indigo-700 `#4338CA` | indigo-300 `#A5B4FC` | 承载文字，需在深底上达到 8.1:1 |
| `--surface-*` | 越靠上层越白 | 越靠上层越亮（`#0A101C` → `#111A2B` → `#162034`） | 深色下无法靠"更白"表达抬升 |
| `--shadow-*` | 主要靠投影 | 主要靠背景明度差 + 描边 | 深色下投影几乎不可见 |

---

## 4. 令牌映射表（旧 → 新）

`⚠️` 标记为**破坏性变更**（视觉会变，需逐页确认）。

### 4.1 颜色

| 旧令牌（`globals.css`） | 旧值 | 新令牌 | 新值 | 备注 |
|---|---|---|---|---|
| `--color-primary` | `#0f172a` | 拆分 ↓ | | ⚠️ |
| ↳ 作为文字色 | | `--text-primary` | `#0F172A` | 值不变 |
| ↳ 作为按钮底色 | | `--brand` | `#4F46E5` | ⚠️ 主按钮由近黑变靛蓝 |
| `--color-primary-accent` | `#3b82f6` | `--brand` | `#4F46E5` | ⚠️ |
| `--color-primary-lighter` | `#f1f5f9` | `--surface-hover` | `#EEF2F7` | ⚠️ |
| `--color-accent` | `#10b981` | 拆分 ↓ | | ⚠️ 取消"强调色"概念 |
| ↳ 品牌强调用途 | | `--brand` | `#4F46E5` | |
| ↳ 成功/健康用途 | | `--success` | `#059669` | |
| ↳ 开关开启态 | | `--brand` | `#4F46E5` | ⚠️ 由绿改品牌色 |
| `--color-accent-soft` | `#ecfdf5` | `--success-subtle` | `#ECFDF5` | 值不变 |
| `--color-success` / `-soft` | `#10b981` / `#ecfdf5` | `--success` / `--success-subtle` | `#059669` / `#ECFDF5` | ⚠️ 主色调用 `-600` 档提对比 |
| `--color-warning` / `-soft` | `#f59e0b` / `#fffbeb` | `--warning` / `--warning-subtle` | `#D97706` / `#FFFBEB` | ⚠️ |
| `--color-danger` / `-soft` | `#ef4444` / `#fef2f2` | `--danger` / `--danger-subtle` | `#DC2626` / `#FEF2F2` | ⚠️ |
| `--color-info` / `-soft` | `#3b82f6` / `#eff6ff` | `--info` / `--info-subtle` | `#0284C7` / `#F0F9FF` | ⚠️ 与品牌蓝区分 |
| `--color-bg` | `#ffffff` | `--surface-canvas` | `#F6F8FB` | ⚠️ 应用底色变浅灰 |
| `--color-bg-subtle` | `#f8fafc` | `--surface-inset` / `--surface-sunken` | `#F6F8FB` / `#EEF2F7` | ⚠️ 按用途二选一 |
| `--color-bg-card` | `#ffffff` | `--surface-default` | `#FFFFFF` | 值不变 |
| `--color-bg-elevated` | `#ffffff` | `--surface-raised` | `#FFFFFF` | 值不变 |
| `--color-bg-hover` | `#f1f5f9` | `--surface-hover` | `#EEF2F7` | ⚠️ |
| `--color-border` | `#e2e8f0` | 拆分 ↓ | | ⚠️ 按用途四选一 |
| ↳ 分隔线 | | `--border-hairline` | `#EEF2F7` | |
| ↳ 卡片轮廓 | | `--border-subtle` | `#E4EAF1` | |
| ↳ 面板/次级按钮 | | `--border-default` | `#D6DEE8` | |
| ↳ 输入框轮廓 | | `--border-field` | `#B9C4D2` | |
| `--color-border-hover` | `#cbd5e1` | `--border-strong` | `#94A3B8` | ⚠️ |
| `--color-border-active` | `#0f172a` | 删除 → `--focus-ring` | `#4F46E5` | ⚠️ 语义从"描边变深"改为"焦点环" |
| `--color-text` | `#0f172a` | `--text-primary` | `#0F172A` | 值不变 |
| `--color-text-secondary` | `#475569` | `--text-secondary` | `#475569` | 值不变 |
| `--color-text-muted` | `#94a3b8` | 拆分 ↓ | | ⚠️ 对比度修复 |
| ↳ 承载信息的辅助文字 | | `--text-tertiary` | `#64748B` | 2.72:1 → 4.76:1 |
| ↳ 仅禁用态 | | `--text-disabled` | `#94A3B8` | 值不变 |
| `--color-text-inverse` | `#ffffff` | `--text-inverse` | `#FFFFFF` | 值不变 |

### 4.2 圆角 / 阴影 / 动效

| 旧令牌 | 旧值 | 新令牌 | 新值 | 备注 |
|---|---|---|---|---|
| `--radius-xs` | `4px` | `--radius-xs` | `3px` | ⚠️ |
| `--radius-sm` | `6px` | `--radius-sm` | `5px` | ⚠️ |
| `--radius-md` | `8px` | `--radius-md` | `7px` | ⚠️ |
| `--radius-lg` | `12px` | `--radius-lg` | `10px` | ⚠️ |
| `--radius-xl` | `16px` | `--radius-xl` | `14px` | ⚠️ |
| `--radius-full` | `9999px` | `--radius-full` | `9999px` | 值不变 |
| `--shadow-sm` | `0 1px 2px …` | `--shadow-xs` | `0 1px 2px …` | ⚠️ 整体下移一档，新增 `--shadow-xl` |
| `--shadow-md/lg/xl` | … | `--shadow-sm/md/lg` | 重新取值 | ⚠️ |
| `--shadow-inner` | `inset …` | 删除 | | 全项目仅 1 处引用 |
| `--ease-out` | `cubic-bezier(.16,1,.3,1)` | `--ease-decelerate` | 同值 | 重命名 |
| — | — | `--ease-standard` | `cubic-bezier(.2,0,0,1)` | 新增，通用位移 |
| — | — | `--ease-accelerate` | `cubic-bezier(.3,0,.8,.15)` | 新增，出场 |
| — | — | `--ease-spring` | `cubic-bezier(.34,1.42,.64,1)` | 新增，开关滑块 |
| `--transition-fast` | `150ms` | `--duration-fast` | `140ms` | ⚠️ 拆为 duration + easing 两个维度 |
| `--transition-normal` | `300ms` | `--duration-normal` | `200ms` | ⚠️ |
| `--transition-slow` | `500ms` | `--duration-slow` | `320ms` | ⚠️ 另新增 `-slower: 480ms` |

### 4.3 类名

| 旧类名 | 新类名 | 备注 |
|---|---|---|
| `.btn` / `.btn-primary` / `.btn-secondary` / `.btn-ghost` / `.btn-danger` / `.btn-danger-ghost` | `.btn` + `.btn--primary` / `--secondary` / `--ghost` / `--danger` / `--danger-ghost` | BEM 修饰符，新增 `--subtle` / `--link` / `--xs` / `--xl` / `--block` |
| `.btn-sm` / `.btn-icon` | `.btn--sm` / `.btn--icon` | 另新增 `--xs` / `--md` / `--lg` / `--xl` 五档 |
| `.status-toggle` | `.switch` + `.switch-track` | ⚠️ 开启态由绿改品牌色 |
| `.tag` | `.tag` | 去掉 `text-transform:uppercase`（中文标签不需要） |
| `.method-badge` / `.method-get` | `.method` + `.method--get` | 五色收进令牌 |
| `.form-input` / `.form-select` / `.form-textarea` | `.input` / `.select` / `.textarea` | 高度统一由 `--control-height-lg` 决定 |
| `.tabs` / `.tab` | `.seg`（分段控件） | `.tab.active` 的"白底 + 阴影环"手法保留并令牌化为 `--shadow-ring` |
| `.modal-*` | `.modal` / `.modal-head` / `.modal-body` / `.modal-foot` | |
| `.toast` | `.toast` | ⚠️ 由实色底改为浮层卡片 + 图标，避免与品牌色撞车 |
| `.mock-item` / `.dep-item` / `.apiItem` | `.row-item` | 三处同类列表项合并 |
| `.emptyCenter` / `.emptyState` / `.listEmpty` / `.researchEmpty` / `.emptyStateCompact` | `.empty` + `.empty-icon` | 五处空态合并 |
| `.pipeStrip` / `.pipeNode` | `.pipes` / `.pipe` | 新增状态修饰符 `--active` / `--ok` / `--err` / `--skip` |
| `.dep-kind-*`（6 色） | `.badge--outline` | ⚠️ 来源标签去色，颜色预算留给状态 |

---

## 5. 全局替换清单

按"改动量 ÷ 收益"排序，每项都可独立提交。

| # | 动作 | 规模 | 收益 |
|---|---|---|---|
| 1 | 把 121 处 `#fff` / `#ffffff` 替换为 `--surface-default` / `--surface-raised` | 25 个文件 | **解锁深色模式的前置条件** |
| 2 | 把 53 处裸 hex（`globals.css` 外）替换为语义令牌 | 11 个文件 | 消除旁路 |
| 3 | 21 处 `outline: none` 配套全局 `:focus-visible` | 12 个文件 | 修复 WCAG 2.4.7 |
| 4 | `--color-text-muted` 的使用点按"承载信息 / 仅禁用"二分 | 全站 | 修复 WCAG 1.4.3 |
| 5 | 32 种间距取值收敛到 13 档 | 26 个文件 | 视觉节奏统一 |
| 6 | 16 种裸 `border-radius` 收敛到 6 档 | 26 个文件 | 同上 |
| 7 | 27 种 `z-index` 收敛到 9 档 | 全站 | 浮层遮挡可预测 |
| 8 | 658 处 `rgba()` 中的状态色/品牌色替换为令牌 | 全站 | 深色模式可用 |
| 9 | 三套 `.toast` / 五套空态实现合并 | 8 个文件 | 维护成本 |
| 10 | `page.tsx:254` 的 `<style dangerouslySetInnerHTML>` 注入关键帧改为 CSS 类 | 1 处 | 移除反模式 |

---

## 6. 组件规范要点

完整可交互示例见 `index.html` 第 09–16 节。以下是必须遵守的硬约束。

### 按钮
- 一个视图内**最多一个** `--primary`。
- 破坏性动作一律 `--danger`，且不得与 `--primary` 相邻（物理间隔 ≥ 8px）。
- 桌面表格行内可用 22/26px 高，但相邻可点元素间距 ≥ 8px；移动端一律 44px（`--control-touch-min`）。

### 表单
- 控件高度统一 `--control-height-lg`（38px），移动端升到 44px。
- 校验错误与帮助文案**共用同一位置**，避免布局跳动。
- 输入框轮廓用 `--border-field`，聚焦时由 `--focus-ring-shadow` 补足非文本对比度要求。

### 列表项
- 选中态用"品牌色底 + 左侧 2px 竖条 + 图标染色"三重编码，不依赖单一颜色。
- 默认态下的次要操作（开关、复制按钮）降低对比度，悬停提升，减少视觉噪音。

### 表格
- 必须使用语义 `<table>` + `<th scope>`，禁止 div 模拟。
- 表头 `--row-height-default`（32–36px），数据行 `--row-height-relaxed`（44px）。
- 数字列一律 `font-variant-numeric: tabular-nums` + 等宽字体。

### 浮层阶梯
| 通道 | 组件 | 遮罩 | 适用 |
|---|---|---|---|
| 内联 | `.banner` | 无 | 页面级说明、规则提示 |
| 轻提示 | `.toast` | 无 | 操作结果反馈，3s 自动消失 |
| 抽屉 | `.drawer` | `--surface-scrim` | 详情查看、就地编辑，不打断上下文 |
| 模态 | `.modal` | `--surface-overlay` | 破坏性确认、多步流程 |

规则：能内联解决的不用轻提示，能用抽屉解决的不用模态。

### 代码面
明暗主题下**恒为深底**（`--code-bg`）。理由：与 VS Code / Postman 建立的开发者心智一致；同时让"这是代码"与"这是配置表单"一眼可分。既然代码面不随主题反转，语法色只维护一套深底取值，杜绝双份漂移。

---

## 7. 无障碍验收清单

目标 **WCAG 2.2 AA**。

- [ ] 正文对比度 ≥ 4.5:1：主/次/辅助三档文字全部达标（新值为 17.9 / 7.58 / 4.76 : 1）
- [ ] 非文本对比度 ≥ 3:1：输入框边界由 `--focus-ring-shadow` 补足
- [ ] 全部交互元素可 Tab 到达，Tab 顺序与视觉顺序一致
- [ ] `:focus-visible` 全局唯一实现（2px 品牌色 + 2px 偏移）
- [ ] 抽屉 / 模态实现焦点陷阱，Esc 关闭并把焦点归还触发元素
- [ ] 图标按钮必须有 `aria-label`
- [ ] 提示类用 `role="status"`（礼貌）/ 错误类用 `role="alert"`（打断）
- [ ] 表格使用语义标签与 `scope`
- [ ] 状态不靠颜色单独传达（HTTP 方法保留字母、状态带圆点与文案）
- [ ] 全局响应 `prefers-reduced-motion`（已内置于 `tokens.css`）
- [ ] 200% 文本缩放无横向滚动 / 裁切 / 重叠
- [ ] 移动端触控目标 ≥ 44 × 44px
- [ ] 页面首元素为「跳至主内容」链接（`.skip-link` 已在 `tokens.css` 内）

---

## 8. 分阶段落地方案

每阶段可独立验收、可独立回滚。

**阶段 0 · 零风险接入（不改变任何视觉）**
1. 把 `design-system/tokens.css` 引入 `layout.tsx`。
2. 在 `tokens.css` 里为旧变量追加别名，例如 `--color-primary: var(--brand)`，让旧代码继续工作。
3. 验收：逐页截图对比，像素差异应为 0。

**阶段 1 · 解锁深色模式（收益最高）**
4. 替换 121 处 `#fff` / `#ffffff` → `--surface-*`。
5. 替换 658 处 `rgba()` 中的状态色 / 品牌色为令牌。
6. 验收：切换 `data-theme="dark"`，逐页检查无"白块残留"。

**阶段 2 · 无障碍修复**
7. 补全局 `:focus-visible`，逐个核验 21 处 `outline: none` 的替代方案。
8. `--color-text-muted` 使用点二分（承载信息 / 禁用）。
9. 验收：axe DevTools 零 critical；纯键盘完成一次完整建接口流程。

**阶段 3 · 尺度收敛**
10. 间距 32 → 13 档；圆角 16 → 6 档；`z-index` 27 → 9 档。
11. 验收：全站截图 diff 人工复核，确认所有变化都是预期的。

**阶段 4 · 组件重整**
12. 按第 4.3 节映射表逐页迁移类名；合并三套 `.toast`、五套空态。
13. 建议顺序：`globals.css` → `page`（Mock 工作台）→ `official-api` → `official-trace` → `api-forward` → 其余。

**阶段 5 · 深色模式正式发布**
14. 主题切换入口 + `localStorage` 持久化 + 跟随 `prefers-color-scheme`。
15. 验收：深色下三档文字对比度复测（15.1 / 8.6 / 5.2 : 1）。

---

## 9. 未做的事与已知取舍

写明边界，避免后续被误解为"已经改好了"。

1. **本次没有修改 `src/` 下任何一行代码。** 全部产物在 `design-system/` 内，是新增文件，不影响现有构建（Next.js 只构建 `src/app`，根级 HTML/CSS 为静态文件）。
2. **原型是静态 HTML，不接真实数据、不含真实交互逻辑。** 按钮、表格、抽屉均为视觉呈现；命令面板与缩放/主题切换是可用的，其余为示意。
3. **画板覆盖 9 个一级页面 + 全局框架。** 三个二级路由（`official-api/[id]`、`db-api-editor/[id]`、`database-instances/metrics`）未单独出画板，但它们的全部组件形态（表单、表格、抽屉、树、语义映射）已在规范内覆盖。
4. **对比度数值是我按 WCAG 相对亮度公式手工计算的**，取整到两位小数。建议落地后用 axe DevTools / Lighthouse 复测确认。
5. **`--border-field: #B9C4D2` 对白底的对比度为 1.81:1，低于 3:1。** 这是刻意取舍：现代设计系统普遍将输入框边界作为"可见但非关键"的装饰，把 3:1 的非文本对比度要求交给聚焦态环（`#4F46E5`，6.29:1）承担。如果你的合规要求必须让边框本身达标，请把 `--border-field` 改为 `--forge-ink-400`（`#94A3B8`，2.58:1）或 `--forge-ink-500`（`#64748B`，4.76:1）——后者视觉偏重，需同步评估。
6. **深色模式的第一版未覆盖代码编辑器内部**。`JsonEditor` / `Monaco` 的主题需单独配置（Monaco 有 `vs-dark`，但产品自有编辑器需要手工映射令牌）。
7. **未做响应式断点的完整验证。** 原型画板固定在 1440 × 900（这是该产品的主要工作场景）。断点策略（720 / 1080 / 1440）已在规范中声明，但平板与移动端布局需要单独出图。
8. **`--radius-*` 与 `--shadow-*` 的破坏性变更需要视觉确认。** 圆角整体收小 1–2px、阴影整体下移一档，是这套规范里最"看得见"的改动。如果评审后认为变化过大，可以只采用令牌体系而保留旧数值。

---

## 10. 评审时需要拍板的三件事（v2.1 更新）

1. **是否接受「主按钮用墨色实底」**。这是全站观感变化最大的一项：主操作不再有品牌色，界面整体从「有色」变为「几乎无彩 + 少量信号色」。收益是冷静可信的工作台气质；代价是品牌识别度降低（这是内部工具，可接受）。
2. **是否接受钢蓝取代靛蓝**。`#255487` 的饱和度约为原 `#4F46E5` 的一半，观感更「基础设施」而非「SaaS」。如果你希望保留更强的品牌感，可以在 `tokens.css` 里只改 `--forge-brand-*` 八个值，其余全部不动。
3. **是否接受圆角再收紧一档**（卡片 10 → 6px、按钮 7 → 4px）。这是 v2.1 相对 v2.0 最「看得见」的改动。若认为过硬，把 `--radius-*` 五个值回调即可，不影响其余体系。

---

## 11. 指标图表专项规范（v1.0 新增 · v1.1 调用量图双栏重做）

完整规范、可交互原型与结构解剖见 `charts.html`；组件样式见 `charts.css`。这里只记录**不可回退的硬约束**。

### 11.1 两种图的分工

| 图 | 目的 | 维度 | 视觉编码 |
|---|---|---|---|
| QPS 峰值趋势 | 定位峰值时刻与量级 | 秒 / 分 / 时 / 日 / 周 / 月 | 单序列折线 1.6px + 极淡面积（品牌色 14% → 0）+ 峰值标记 + 告警阈值虚线 |
| 调用量 | 总量走势 + 失败定位 | 时 / 日 / 周 / 月 / 年 | **双栏**：上栏 160px 调用量柱（纯品牌钢蓝，超阈值桶加 4px danger 柱帽）+ 下栏 48px 失败率条带（自己的 % 量尺）；可选叠加上一周期虚线轮廓柱 |

### 11.2 硬约束

1. **数据序列只有一个颜色**：`--brand`（钢蓝）。折线与柱体同源，界面里不出现第三种"主色"；绿色只留给状态徽章。
2. **颜色不单独承载语义**。超过告警阈值时，峰值标签的**文案**同时由「峰值」改为「超阈值」，色值同步转 danger；调用量图上除颜色外还有**柱帽这一形状差异**。
3. **自定义时间范围是一等公民**：面板控制条内直接提供「快捷范围 + 起止时间（datetime-local）+ 应用」，并把最终的 `granularity / from / to / timeZone` 以只读代码条回显，便于核对。`from / to` 提交前转 ISO UTC，并随请求带上 `timeZone`，保证"按日"桶边界对齐到用户本地日历的 00:00。
4. **桶宽由跨度推导**，不由维度固定：`桶宽 = max(维度最小单位, ceil(跨度 / 桶数上限 / 最小单位) × 最小单位)`，实际桶数 `floor(跨度 / 桶宽)`，右端对齐 `to`。避免自定义大跨度时拉出上千个桶。
5. **X 标签采样按标签像素宽度算**：`step = max(ceil(标签宽×1.1 / 列宽), ceil(桶数/9))`。按列数采样会让「列宽 16px / 标签宽 58px」的维度直接重叠加字。
6. **不用统计卡片**：区间指标走「数据带」——上下各一条 hairline、竖线分隔的横向数据条，数字用等宽字号 14px。
7. **坐标轴文字 11px 等宽 + `--text-tertiary`**（5.86:1，达标），不用 `--text-disabled`。数字刻度用中文量级（万 / 亿），不出现 `k` 与 `万` 混排。
8. **tooltip 是浮层卡片**：`--surface-raised` + `--border-default` + `--shadow-popover`，明暗主题通吃；不用深色实底（旧实现的 `#0f172a` 在深色主题下会与画布糊在一起）。数值阈值也**不进绘图区**（横向滚动会把它带出视野），放在控制条与轴侧短刻度处。
9. **每张图必须提供「数据表」替代**：同一批桶输出语义化 `<table>`（含 `caption`），SVG 标 `aria-hidden`。
10. **单桶不画线**：跨度恰好等于桶宽时只画数据点，并在 hint 中说明，避免渲染出一条零长线段或整屏空白。
11. **加载态用骨架不用转圈**：骨架列高按桶列宽铺开，脉冲 1.6s；骨架填充至少要对白卡有 1.33:1（`--border-subtle`），`--surface-sunken` 只有 1.06:1，等于看不见。
12. **禁止按比例堆叠「失败量」**：失败率 2% 时 200px 柱高下红段只有 4px。总量与失败率**分栏**处理，各自有量尺；柱体本身不带任何失败着色（每根柱都带点红 = 颜色通胀）。同理，副栏量尺取 `nice(max(最大失败率×1.15, 阈值×1.35, 0.5))`，允许尖峰压低常态桶——尖峰本身就是要看的东西。
13. **周期对比是可选视图选项**：开启后请求加 `compare=previous`，上期以「柱宽 + 8px、两侧各露 4px」的虚线轮廓叠在同一列，增减不依赖遮挡关系即可读出；切换维度/时间范围时保留该开关。

### 11.3 落地路径

现有 `src/app/official-api/[id]/QpsChart.tsx` 与 `CallTrendChart.tsx` 是旧令牌实现（`--color-border` / `--color-bg-subtle` / `--color-primary` / 内联样式 / 深色 tooltip / 下划线 tab / 蓝色渐变柱）。
替换顺序：① 分段控件 `.segmented` → `.seg`；② 面板与图表区的内联样式 → `mc-` 类；③ 颜色映射见 §4.1；④ 补控制条与数据带；⑤ **调用量图拆成双栏**（上栏去掉失败段堆叠、改柱帽；新增副栏与共享游标）；⑥ 补数据表替代与键盘漫游 tabindex。**本次未改动 `src/` 下任何文件**，替换属于独立提交。

---

