# Forge / API Studio · 交互体验设计方案

> 版本：v1.1 · 作者：ux-designer（ui-forge）
> 范围：**仅交互与可用性设计 + 核验结论**。**本次任务为纯设计交付：`src/` 下 103 个文件 SHA-256 与基线一致，代码零改动**，不引入依赖（可一键复核：`design-system/verify-no-code-change.sh`）。文中的「实现时 / 实现方须知」均指后续落地方参考施工，**不属于本方案的前置依赖**。
> 视觉令牌以 `design-system/tokens.css`（v2.1，OKLCH，明暗双主题）为唯一来源，本文只引用、不重定义。
> 风格基准：`/Users/xinsd/Documents/ths_workspace/xinsd-api/.impeccable.md`——专业、冷静、可信；工作台属性；克制而稳定；默认浅色。

## 0. 如何读这份文档

- 每条结论尽量给 **`文件:行号`** 证据，并标注置信度：**【确证】**（我亲自读到代码）/ **【高度可信】**（代码强证据，但需运行时确认行为）/ **【未证实】**（未验证，标注为待办）。
- 优先级以「**开发者会不会因此卡住**」排序，而非以规范条款排序。
- 用户画像：**后端开发 / 数据分析 / 平台研发**。键盘操作占比显著高于 C 端用户 → 键盘可达性、焦点管理、批量操作效率、信息密度的优先级**高于任何装饰性动效**。

---

## 1. 现状核验结论

### 1.1 头部指标复核（与 team-lead 提供值对照）

| 指标 | team-lead 提供 | 我实测 | 结论 |
|---|---|---|---|
| `outline: none` | 24 处 | **24 处** | ✅ 一致（逐条见 §3.3） |
| `:focus-visible` 规则 | 5 处 | **5 处** | ✅ 一致（**且全部是组件级，无一处全局**） |
| `aria-label` | 47 处 | **47 处** | ✅ 一致 |
| `role="…"` | 31 处 | **38 处** | ⚠️ **差异 +7**，team-lead 值偏低 |
| 语义 `<table>` | 8 处 | **8 处** | ✅ 一致 |
| CSS 文件 / 行数 | 27 / 17530 | **27 / 17530** | ✅ 一致 |
| TSX + TS 文件 | 75 | **75** | ✅ 一致 |

> 复核 `role=` 的构成（`grep -rho 'role="[a-z]*"' | sort | uniq -c`）：`option`×12、`dialog`×8、`group`×6、`menuitem`×2、`menu`×2、`listbox`×2、`tablist`×1、`tab`×1、`switch`×1、**`status`×1**、`combobox`×1、`button`×1。合计 38。
> **注意这里的两个关键空洞**：全站只有 **1 处 `role="status"`**、**0 处 `role="alert"`**、**1 处 `role="switch"`**。轻提示与错误几乎全靠视觉，读屏器基本收不到（详见 §4.4、§4.3）。

### 1.2 事实基线：`tokens.css` 与运行时是两套样式（影响所有视觉修复的定性）

**【确证】** `rg 'tokens.css' src` → **零命中**。应用真正加载的样式入口是 `src/app/layout.tsx:2` 的 `import "./globals.css"`。`tokens.css` 是**设计侧已定稿的令牌源**，`globals.css` 是**运行时的实际样式**，两者当前并未打通。

**【确证】** `src/app/globals.css` 仍是 **v2.0 时代的调色板**：
- L2：`@import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans…')` —— 与 tokens.css v2.1「移除 Google Fonts、改系统字体栈」的决策**相反**；
- L6 `--color-primary: #0f172a`、L46 `--font-sans: 'Plus Jakarta Sans'…` —— 全部为硬编码 sRGB，**不是 OKLCH 三层令牌**；
- 全文**没有** `:focus-visible`、**没有** `prefers-reduced-motion`。

**这对本方案意味着什么（写给实现方）**：
1. tokens.css 里那套「全局 `:focus-visible` + `--focus-ring-shadow`」**在运行时一行都没有生效**。所以「焦点指示器缺失」不是 24 处的问题，而是**全局零基线**的问题——**任何视觉修复的第一步，都是先让运行时具备一条全局焦点环兜底**，否则后续每条 `:focus-visible` 都要各写各的。
2. 但**只有全局兜底还不够**：那 24 处 `outline: none` 的特异性高于全局 `:focus-visible`，**必须逐条删改**（见 §3.3）。
3. **本次任务范围为纯设计交付，代码未做任何改动**（`src/` 下 103 个文件 SHA-256 与基线一致，可用 `design-system/verify-no-code-change.sh` 复核）。因此本节陈述的是**实现时的前置条件**，而不是本方案的前置依赖；方案本身可直接使用，不等待任何落地。

### 1.3 五类问题的逐条核验

#### ① 空态实现 —— 【确证】实际 **≥9 套**，不是 5 套

team-lead 列了 5 个类名。实际存在于 CSS 的空态相关类：

| 类名 | 位置 | 结构特征 |
|---|---|---|
| `.emptyCenter` | `src/app/page.module.css:305`、**`src/app/api-client/page.module.css:78`**、**`src/app/api-forward/page.module.css:78`** | 同名 3 份，flex 居中，有 icon+strong+p |
| `.emptyState` | `src/app/scheduled-tasks/page.module.css:906`、`src/app/model-management/page.module.css:450`、`src/app/database-instances/page.module.css:939`、`src/app/nl2data/page.module.css:466` | 同名 4 份，**虚线边框 + 渐变底**，与 `.emptyCenter` 视觉完全不同 |
| `.emptyStateInner/Title/Desc` | `src/app/nl2data/page.module.css:478/487/493` | nl2data 专属三件套 |
| `.listEmpty / .listEmptyText / .listEmptyHint` | `src/app/api-forward/page.module.css:297/307/311` | 纯文字 + 灰字提示 |
| `.researchEmpty` | `src/app/nl2data/page.module.css:336` | nl2data 研究区空态 |
| `.emptyStateCompact` | `src/app/database-instances/page.module.css:955` | 紧凑版，实底 |
| `.redisEmptyState` | `src/app/api-forward/page.module.css:144` | Redis 专属空态 |

**额外**：`src/app/page.tsx:293-297` 里还有**第 10 种**——一个 inline 样式的 `<p>`：
```
{filteredMocks.length === 0 && (
  <p style={{ textAlign:'center', fontSize:12.5, color:'var(--color-text-muted)', padding:'28px 8px' }}>
    {mocks.length === 0 ? '暂无接口，点击右上角新建' : '未找到匹配结果'}
  </p>
)}
```
值得肯定的是：**这里已经区分了「无数据」与「无搜索结果」两种文案**（唯一做到的），但它是内联裸样式，没有图标、没有动作按钮，且与其余 9 套并存。

→ 统一方案见 §4.1。

#### ② 轻提示（toast）—— 【确证】实际 **5 套**，不是 3 套

| 位置 | 特征 | 无障碍 |
|---|---|---|
| `src/app/globals.css:858`（`.toast` + `.toast-success/-error`） | `position:fixed; bottom:32px; right:32px`（**右下**）；`background:var(--color-primary)`；`animation: slideInRight` | 无 |
| `src/app/scheduled-tasks/page.module.css:1057` | `right:28px; bottom:28px`（**右下**）；`rgba(15,23,42,0.94)`；**`z-index:200`** | 无 |
| `src/app/model-management/page.module.css:466` | 与 scheduled-tasks 近似 | 无 |
| `src/app/database-instances/page.module.css:970` | 同上 | 无 |
| `src/app/database-instances/metrics/page.module.css:815` | 同上 | 无 |

**三个问题点**：
1. **位置不一致**：globals 的 `.toast` 与其余 4 套的偏移量、底色、z-index 都不同（`z-index:1000` vs `200`）。
2. **z-index 打架**：globals.css:872 写死 `z-index:1000`（**不是令牌**），而 `tokens.css` 规定浮层体系 `--z-tooltip:800 / --z-command:900 / --z-toast:700`。若产品要加 `⌘K` 命令面板（`--z-command:900`），toast 的 `1000` 会**盖住命令面板**。这是 §6 快捷键设计的一个具体冲突。
3. **无障碍几乎全缺**：全站仅 `src/app/api-forward/page.tsx:1155` 一处写了 `role="status" aria-live="polite"`。其余（含 `src/app/page.tsx:470-475`）**无 live region**，读屏器静默；且**错误类 toast 也走 `role="status"`（polite）**，对「保存失败」这类需要立刻告知的信息是弱通告。

→ 统一方案见 §4.4。

#### ③ `@keyframes spin` 重复 —— 【确证】精确 5 处，连同名变体共 6 处

> 口径说明：`rg '@keyframes spin'` 得 **6 处**（含变体 `spinIcon`）；其中 `@keyframes spin {…}` **精确同名 5 处**（下表），另 1 处为 `@keyframes spinIcon`。

| 位置 | 形式 |
|---|---|
| `src/app/api-forward/page.module.css:671` | 正规 CSS |
| `src/app/page.tsx:254` | **`<style dangerouslySetInnerHTML={{__html: '@keyframes spin {…}'}}/>`** |
| `src/app/official-api/page.tsx:260` | 同上（`dangerouslySetInnerHTML`） |
| `src/app/api-client/page.tsx:958` | 同上（`dangerouslySetInnerHTML` 多行，字符串自 957 行起） |
| `src/components/GroupVarsModal.tsx:103` | 同上（`dangerouslySetInnerHTML`） |

**其中 4 处靠 `dangerouslySetInnerHTML` 注入**（`page.tsx:254`、`official-api:260`、`api-client:958`、`GroupVarsModal:103`）。
另有变体 `@keyframes spinIcon`（`src/components/orchestration.module.css:490`）与 `@keyframes dep-rotate`（`src/app/globals.css:1060`）。

→ 处置见 §4.2（统一为 `<Spinner/>` / `<Skeleton/>`，关键帧进全局 CSS）。

#### ④ 错误提示形态 —— 【确证】**≥8 种**

| 形态 | 位置 |
|---|---|
| `.dep-error` | `src/app/globals.css:1047` |
| `.errorText` | `src/app/nl2data/page.module.css:499` |
| `.errorBanner` | `src/app/official-trace/page.module.css:467` |
| `.inlineNotice / -Title / -Text / -Actions` | `src/app/nl2data/page.module.css:109/119/127/133` |
| `.error` | `version-history-dialog.module.css:87`（official-api 与 scheduled-tasks 各一份）、`ai-diagnose-dialog.module.css:226`、`call-history-dialog.module.css:193`、`publish-dialog.module.css:181` |
| `.notice` | `src/app/official-api/publish-dialog.module.css:162` |
| `.toast.error` | 5 处 toast 模块 |
| `.statusBadge.error` | `src/app/database-instances/page.module.css:458` |
| `ErrorDialog` 组件 | `src/components/ErrorDialog.tsx`（模态，「知道了」关闭） |

更关键的**语义误用**（不只是样式不统一，是**用错了容器**）：
- `src/app/api-client/page.tsx:422`：`showToast('请求体 JSON 格式有误，请先修复后再发送', 'error')` —— **校验失败用了 3 秒自动消失的 toast**。用户还没看清就没了，而且没有任何字段级定位。
- `src/app/page.tsx:67/90/208`：`showToast('获取接口列表失败' | '加载接口详情失败' | '切换状态失败', 'error')` —— **可重试的临时失败也塞进 toast**，3 秒后无影无踪，用户不知道要不要重试、怎么重试。

→ 三类错误分流方案见 §4.3。

#### ⑤ 焦点指示器 —— 【确证】5 处 `:focus-visible` 全部局部，无全局兜底

5 处全部为组件私有，且**各自发明了不同视觉**：
- `src/components/date-time-input.module.css:37` → `box-shadow: 0 0 0 3px rgba(59,130,246,.12)`（自定义蓝）；
- `src/components/orchestration.module.css:1934` → `.nodeConfigDrawer:focus-visible`；
- `src/app/database-instances/metrics/page.module.css:697` → 只是「聚焦时显示 tooltip」；
- `src/app/scheduled-tasks/page.module.css:374` → `.formTabs button:focus-visible`；
- `src/app/scheduled-tasks/page.module.css:653` → `.switchControl input:focus-visible`。

其余交互控件用 `:focus` + box-shadow（globals.css:402/597/675…）或**什么都没有**。逐条处置见 §3.3。

---

## 2. 核心交互问题诊断（按「用户会卡住」排序）

### P-1 ★★★ 键盘走不完「新建接口」这条主链（阻断级）

developer 用键盘从零新建一个 Mock 接口，实测会在**至少 4 个点断掉**：

| 步骤 | 断点 | 证据 |
|---|---|---|
| 1. 进入页面 | 侧栏 10 个导航链接排在正文前面，**没有 skip-link**。`tokens.css:536` 定义了 `.skip-link` 类，但 `src/app/layout.tsx` **从未使用**，`<main className="app-main">`（layout.tsx:50）也没有 `id` 或 `tabIndex`。键盘用户每次要 Tab 10 次才能到内容区。 | layout.tsx:50、Sidebar.tsx:66-104 |
| 2. 新建 | 可达（`page.tsx:267` 是真 `<button>`）。 | ✅ |
| 3. 左侧分组的展开/收起 | **完全不可键盘操作**。`page.tsx:300-303` 是 `<div className={styles.groupHead} onClick={toggleGroup}>`——**没有 `role`、没有 `tabIndex`、没有 `onKeyDown`**。键盘用户永远打不开/收不起分组。 | page.tsx:300-325 |
| 4. 选中接口项 | 半可用。`page.tsx:327-334`：`role="button" tabIndex={0} onKeyDown={e => e.key==='Enter' && handleEdit(mock)}`——**只认 Enter，不认 Space**（原生 button 两者都认），键盘老手按 Space 会没反应。 | page.tsx:330/333 |
| 5. 启用/禁用开关 | **语义缺失**。`page.tsx:336-343` 是 `<button className="status-toggle">`，**无 `aria-label`、无 `aria-pressed`/`aria-checked`**，只有 `title`。读屏器读出的是「按钮」而不知道「哪个接口的开关、当前开还是关」。全站唯一规范的开关在 `database-instances/metrics/page.tsx:936`（`role="switch"` + `aria-checked`），说明团队知道怎么做，只是没复用。 | page.tsx:336-343 |
| 6. 三个模式切换（配置设计/运行调试/依赖关系） | **键盘可点，但语义为空**。`page.tsx:401-411` 用 `.tabs/.tab` 类（globals.css:818/827）——**没有 `role="tablist"`、没有 `role="tab"`、没有 `aria-selected`、没有方向键**。这正是「我现在在哪」的控件，却是三个哑按钮。 | page.tsx:401-411 |
| 7. 保存 | 可达（`page.tsx:413` 真 button），但**不能只靠键盘触发试跑**——「运行调试」是切一个 tab，然后 `MockRunPanel.tsx:131` 的「发送请求」按钮需要手动找到。 | page.tsx:405、MockRunPanel.tsx:131 |

**一句话**：主链在第 3 步就断了（分组不可键盘操作），第 5、6 步语义缺失，第 1 步没有入口加速。

### P-2 ★★★ 多步骤调试缺「位置感」——界面没回答「我在哪 / 上一步 / 下一步」

`page.tsx` 的编辑区在**同一个面板内**切换三种视图（design / run / dep，`page.tsx:16`）。但：
- 切换控件是无语义的三按钮（见 P-1 第 6 点），**没有 `aria-selected`**，读屏器不知道当前视图；
- 视图切换**不写入 URL 的独立状态**（只有 `?edit=<id>` / `?new=1`，见 `page.tsx:98-121`），所以「配置→试跑→保存」这条链**刷新即回退到 design**，且**状态不在浏览器历史里**，无法用后退键回到上一步视图；
- 试跑结果（`MockRunPanel.tsx`）与配置区**没有共享的视觉锚点说明「这是哪次保存之后的试跑」**，开发者改完配置再试跑时，容易不确定「我试的是哪版」。

→ 「我在哪 → 上一步 → 下一步」三个问题的现状回答：**「我在哪」弱（哑按钮）**、**「上一步」无（不进历史）**、**「下一步」靠猜**。修复见 §5。

### P-3 ★★☆ 危险操作的防线与后果不匹配（不可逆 → 用可逆形态）

- **做得对的地方**：删除接口用了 `useConfirm({ danger: true, confirmText:'删除' })`（`page.tsx:181`），database-instances 删除也确认（`database-instances/page.tsx:660`），覆盖保存有一整套 `useUnsavedChangesGuard`（210 行，含 `beforeunload` + `popstate` 拦截，`use-unsaved-changes-guard.ts:150-193`）。这套守卫是**本项目交互基建里质量最高的一块**。
- **不匹配的地方**：
  1. **`ConfirmDialog` 自身没有 Esc、没有焦点陷阱、没有打开时聚焦、没有 `role="dialog"`/`aria-modal`**（`ConfirmDialog.tsx` 全文 87 行，无 `useEscClose`、无 focus 逻辑）。→ 键盘用户的删除确认框：焦点不在框内、Tab 会跑到背后的页面、Esc 关不掉。**这正是 P-1 的同一根因。**
  2. **删除成功后只给 3 秒 toast，无撤销**（`page.tsx:188` `showToast('接口已删除')`）。删除是**不可逆**操作，却用**可逆形态（自动消失、无 Undo）**通知。撤销窗口（Undo）比起「先弹框问一次」更能降低误删代价——现代工作台的做法是「删除即时生效 + 5~10s 内可撤销」，比「删除前拦一道」心理负担更低。**注意：这条建议需要后端支持软删除，属于跨端协作项，见 §9。**
  3. `ErrorDialog`（保存失败）与 `ConfirmDialog` 一样缺 `role`/焦点陷阱/Esc（`ErrorDialog.tsx` 全文 34 行）。

### P-4 ★★ 加载态是「转圈」而不是「骨架」，且会布局跳动

- **首屏**：`page.tsx:250-258` 整页居中一个大转圈（40px，`animation: spin`）+ 一行字，**且关键帧靠 `dangerouslySetInnerHTML` 注入**。转圈期间**没有布局占位**，数据到达后列表从 0 高度撑开，**内容整体跳动**。
- **详情加载**：`page.tsx:24` `detailLoadingId` 只用来把空态文案从「从左侧选择接口」换成「正在加载接口详情…」（`page.tsx:452`），**主面板结构不发生占位变化**——这是对的做法（结构稳定），但视觉上仍没有骨架，用户不知道要等多久。
- 结论：该产品**几乎全是确定结构的列表/表单**，是骨架屏的典型适用场景。规则见 §4.2。

### P-5 ★ 动效不受 `prefers-reduced-motion` 约束

- **【确证】** `grep -rn "prefers-reduced-motion" src` → **0 匹配**。tokens.css:522 里有兜底，但没接入。
- 应用里存在 `slideInUp 400ms`、`fadeIn 200ms`、`slideInRight 300ms`、`.stagger-in` 逐项延迟（globals.css:896-905），以及 `.btn-primary:hover{transform:translateY(-1px)}`、`.stat-card:hover{transform:translateY(-2px)}`（globals.css:250/347）。
- 对前庭敏感用户，成组的位移 + 交错动画是明确的不适源。修复只需一条全局 `@media` 块（§4 / §7 清单）。

### P-6 ★ `hover` 承担了唯一的信息传达

- 多处把「可点击」完全交给 hover（如 `.dep-item:hover`、`.apiItem:hover`），而**键盘聚焦时没有等价反馈**（因 `:focus` 没样式）。
- 连带问题：`.sidebar-link.active`（globals.css:204）用 `box-shadow` 表达选中，但没有 `aria-current="page"`（全站 `aria-current` 只在分页出现，见 `official-api/page.tsx:535`）。侧栏当前位置对读屏器不可知。

---

## 3. 焦点与键盘导航设计

### 3.1 全局焦点环规格（唯一来源，不许再发明）

**目标**：全站键盘焦点**永远可见**，且明暗主题都达 **3:1** 非文本对比（WCAG 2.2 · 1.4.11）。

规格（直接引用 `tokens.css`，不新增颜色）：

| 令牌 | 明色值 | 暗色值 | 用途 |
|---|---|---|---|
| `--focus-ring` | `--forge-brand-500` (#386BA3) | `--forge-brand-400` (#6C99CB) | 环颜色 |
| `--focus-ring-width` | `2px` | `2px` | 环宽 |
| `--focus-ring-offset` | `1px` | `1px` | 与控件的间隙 |
| `--focus-ring-shadow` | `0 0 0 1px var(--surface-default), 0 0 0 3px var(--focus-ring)` | 同结构（用暗色 surface-default） | 组合环，**首选** |

**规则**：
1. **默认用 `outline` 版**（`tokens.css:496` 已给全局兜底）：`outline: 2px solid var(--focus-ring); outline-offset: 1px;`。outline 不占布局、圆角跟随、对 90% 控件够用。
2. **当控件被 `overflow:hidden` 裁剪、或父级需要稳定圆角时，改用 `box-shadow` 版** `box-shadow: var(--focus-ring-shadow);`。
3. **不要用 `:focus` 触发焦点环**——`：focus` 在鼠标点击时也生效，会让鼠标用户看到「点了按钮还留一圈」。一律用 `：focus-visible`。
4. **`outline: none` 唯一合法场景**：`cursor:default` 的非交互装饰元素，或作为对话框容器（`tabIndex={-1}`）并已另有 `：focus-visible` 规则。
5. **暗色注意**：`--focus-ring-shadow` 第一层用 `--surface-default` 作为内间隙色。若控件位于 `surface-canvas`/`surface-sunken` 之上，明暗交界处内间隙会有 1px 色差——**可接受**（肉眼几乎不可辨），但若追求极致可用 `--surface-canvas` 版影子微调。**此点【未证实】，属实现后需实机比对确认的细节**（不影响本方案成立——两种取值的差异在 1px 量级）。

### 3.2 Tab 顺序原则

1. **DOM 顺序 = Tab 顺序**，禁止正 `tabIndex`（`tabindex="0"` 可用，`>0` 禁用）。当前唯一 `tabIndex={0}` 在 `page.tsx:330`（接口项，合理），唯一 `tabIndex={-1}` 在 `NodeConfigDrawer.tsx:63`（对话框容器，合理）。
2. **每个页面的 Tab 第一站应是 skip-link**：`<a href="#main-content" class="skip-link">跳到主内容</a>`，且 `<main id="main-content" tabIndex={-1}>`。复用 `tokens.css:536` 已定义的 `.skip-link`。
3. **复合组件内部用「roving tabindex」**：整组只留 1 个可 Tab 的项，其余用方向键移动（列表、tablist、画布节点都适用）。避免「一个 200 行的列表要 Tab 200 次」。
4. **反向顺序（Shift+Tab）必须闭环**，与正向严格互逆。
5. **侧栏不参与主链**：侧栏 10 个链接是「全局导航」，不应挡在正文前。除 skip-link 外，可考虑侧栏折叠态下整体 `tabindex=-1` + 顶部「导航」按钮展开（**P2，需产品确认**）。见 §9。

### 3.3 24 处 `outline: none` 逐条处置

图例：**补环**＝当前无任何可见焦点指示，必须补 `:focus-visible` 焦点环（最高优先）；**替换**＝有自定义 box-shadow/border 替代，改为标准令牌环；**保留**＝非交互或容器，合法。

| # | 位置 | 选择器 | 现状替代 | 处置 |
|---|---|---|---|---|
| 1 | `globals.css:399` | `.search-bar-input` | `:focus` box-shadow | **替换** |
| 2 | `globals.css:583` | `.form-input, .form-select, .form-textarea` | `:focus` box-shadow | **替换**（全局表单一处，收益最大） |
| 3 | `globals.css:672` | `.form-select-search` | `:focus` border | **替换** |
| 4 | `date-time-input.module.css:40` | `.trigger:focus-visible` | 自有 3px 蓝 | **替换**（语义已对，只换视觉） |
| 5 | `stream-config-editor.module.css:71` | `.chunkInput:focus` | border+background | **替换** |
| 6 | `orchestration.module.css:310` | 校验徽章（`cursor:default`） | 无 | **保留**（非可聚焦） |
| 7 | `orchestration.module.css:1464` | 对话框正文 textarea | **无** | **补环** |
| 8 | `orchestration.module.css:1931` | `.nodeConfigDrawer` | `:focus-visible`@1934 | **保留**（容器），确认环用令牌 |
| 9 | `orchestration.module.css:2212` | 输入控件 | **无** | **补环** |
| 10 | `api-forward/page.module.css:363` | `.nameInput:focus` | **无** | **补环** ⚠️ 最严重 |
| 11 | `api-forward/page.module.css:400` | `.groupInput:hover,:focus` | 仅 border-bottom | **补环** |
| 12 | `api-forward/page.module.css:417` | `.descInput:hover,:focus` | 仅 border-bottom | **补环** |
| 13 | `api-forward/page.module.css:486` | `.requestPathInput:focus` | **无** | **补环** ⚠️ |
| 14 | `official-api/publish-dialog.module.css:153` | `.select:focus,.input:focus` | border-color | **替换** |
| 15 | `official-trace/ai-diagnose-dialog.module.css:133` | `.modelSelect:focus` | border-color | **替换** |
| 16 | `official-api/call-history-dialog.module.css:122` | `.apiSelect:focus` | border-color | **替换** |
| 17 | `official-api/call-history-dialog.module.css:153` | `.searchInput:focus` | border-color | **替换** |
| 18 | `official-api/[id]/detail.module.css:266` | 日期输入 | **无** | **补环** |
| 19 | `official-api/[id]/detail.module.css:1289` | `.pageJump:focus` | border+shadow | **替换** |
| 20 | `database-instances/page.module.css:934` | `.queryEditor:focus` | border+shadow | **替换** |
| 21 | `database-instances/metrics/page.module.css:630` | `.metricInput,.metricSelect:focus` | border+shadow | **替换** |
| 22 | `db-api-editor/[id]/page.module.css:882` | 文本域 | **无** | **补环** |
| 23 | `db-api-editor/[id]/page.module.css:1052` | 文本域 | **无** | **补环** |
| 24 | `nl2data/page.module.css:790` | 文本域 | **无** | **补环** |

**小计（24 = 10 + 12 + 2）：补环 10 处，替换 12 处，保留 2 处。**

> **实现方须知（本表是设计建议，不需要等任何人）**：上表为**逐条处置建议**，位置 / 现状 / 处置 / 理由四列即构成交付物，可直接按表施工。
> ⚠️ **关键陷阱**：**不要指望「加一条全局 `:focus-visible` 就完事」**。这 24 处 `outline: none` 写在各自的 `:focus` / 选择器上，**特异性高于全局 `:focus-visible`**，因此全局兜底**盖不住它们**——必须**逐条删除或改写**，否则补了全局规则这些控件依然没有焦点环。这是本方案**最容易做错的一步**，务必逐条处理：
> - **10 处「补环」**（`api-forward:363/400/417/486`、`orchestration:1464/2212`、`db-api-editor:882/1052`、`nl2data:790`、`official-api/[id]:266`）当前**完全没有**替代指示，是体验最差的一档，优先处理；
> - **12 处「替换」**把它们各自发明的 `box-shadow`/`border-color` 统一成 §3.1 的令牌环；
> - **2 处「保留」**仅限非交互元素与对话框容器。

### 3.4 抽屉 / 模态焦点规则（把已有的好实现推广开）

**已有标杆**：`src/components/orchestration/NodeConfigDrawer.tsx` 是**本项目唯一完整的焦点陷阱**：
- L25 记录 `previousActive`；L26 `panelRef.focus()`；L32-46 Tab 在 `button,input,select,textarea,a[href],[tabindex]:not(-1)` 内循环；L28 Esc 关闭；L51 **关闭时 `previousActive?.focus()` 归还焦点**；L61-63 `role="dialog" aria-label tabIndex={-1}`。

**必须照此修复的组件**（当前全部缺失）：

| 组件 | 缺什么 | 位置 |
|---|---|---|
| `ConfirmDialog` | `role="dialog"`+`aria-modal`+初始聚焦+陷阱+Esc+焦点归还 | `ConfirmDialog.tsx` 全文 |
| `UnsavedChangesDialog` | 同上（**注意它内部有 3 个按钮，陷阱尤其重要**） | `UnsavedChangesDialog.tsx` 全文 |
| `ErrorDialog` | 同上 | `ErrorDialog.tsx` 全文 |
| `CallDetailDrawer` | 有 Esc（L190-195），缺 `role`/陷阱/初始聚焦/焦点归还 | `CallDetailDrawer.tsx:184-209` |
| `official-api/[id]` 抽屉 | 有 `role="dialog"`（L812 附近），需核对陷阱+归还【未证实】 | `official-api/[id]/page.tsx:812` |

**统一规则（写成 `useDialogFocus` / `<DialogShell>` 一个组件，一次修全站）**：
1. 打开时：`role="dialog" aria-modal="true" aria-labelledby={titleId}`，焦点移到对话框内**第一个可聚焦元素**（或对话框本身，若内容以阅读为主）。
2. `Tab`/`Shift+Tab` 在对话框内**循环**，绝不逃逸到背景。
3. `Esc` 关闭——**除非处于提交中（`locked`）**。复用已有 `useEscClose(open, locked, onClose)`（`src/hooks/use-esc-close.ts`，18 行，已实现「locked 不关」，直接可用）。
4. 关闭后焦点**归还到触发元素**。若触发元素已不存在（如删除后行被移除），退回到**逻辑相邻的可聚焦元素**（如列表首项）。
5. **背景加 `aria-hidden` 或 `inert`**，防止读屏器读到被遮挡内容。当前所有对话框都没做（【确证】全站 0 处 `inert`）。
6. 遮罩点击关闭：**危险操作对话框（删除确认）应禁用「点遮罩即关」**，避免误触取消/误触确认。当前 `ConfirmDialog.tsx:62` 遮罩点击 = 取消，尚可；但建议保留焦点在「取消」上而非确认。

### 3.5 复合组件键盘约定

| 组件 | 键盘约定 | 现状 |
|---|---|---|
| **列表项**（接口列表/DB 列表） | 单 Tab 进入 + ↑↓ 移动 + Enter 打开 + Space 切换选中/启用 | 现状为逐项 `tabIndex={0}`（`page.tsx:330`），且只认 Enter。**改 roving tabindex + ↑↓ + Enter/Space** |
| **分组头（可折叠）** | 用真 `<button aria-expanded>`，Enter/Space 切换，←→ 折叠/展开 | 现状是不可聚焦 `<div onClick>`（`page.tsx:300`）❌ |
| **分段控件（tablist）** | `role="tablist"`，每个 `role="tab"` + `aria-selected`；**←→ 移动、Home 跳首、End 跳尾**，`tabindex` 走 roving（选中项=0，其余=-1） | 现状：`page.tsx:401` 三哑按钮 ❌；`official-api/[id]/page.tsx:428-441` 有 `role="tablist/tab"+aria-selected`，但**无方向键/无 roving**【高度可信，需运行时确认】 |
| **开关（switch）** | `role="switch"` + `aria-checked`，Space 切换，Enter 也接受 | 标杆在 `database-instances/metrics/page.tsx:936`；`page.tsx:336` 的 `.status-toggle` 需对齐 |
| **下拉选择** | `FormSelect.tsx` 已实现 ↑↓/Enter/Space/Esc + `aria-haspopup/expanded/controls` + listbox（L173-189、L196-246）——**做得很好**。缺：**Home/End 跳首尾**，且 Esc 后焦点归还已做（L187）✅ | 补 Home/End 即可 |
| **画布节点**（`@xyflow/react`，`FlowCanvas.tsx`） | 节点应可通过 Tab 到达（xyflow v12 默认给节点 `tabindex`），Enter 打开配置抽屉（`NodeConfigDrawer`），Delete 删除需二次确认，方向键微调位置 | **【未证实】** 我没有运行时验证自定义节点的 `tabIndex`/`aria-label`。**列为待验证项**，见 §9。自定义节点的可访问名（节点类型 + 名称）需逐个补 `aria-label` |

### 3.6 快捷键设计（少而准）

**设计原则**：快捷键占用的是「`Ctrl/⌘` + 单键」这一稀缺宪法。开发者工具里，**只有高频且无歧义的操作才配**，否则会与浏览器/系统/输入法打架。

**建议配置（P1，需前端确认可行性）**：

| 快捷键 | 动作 | 作用域 | 理由 |
|---|---|---|---|
| `⌘/Ctrl + S` | 保存当前配置 | 编辑器页 | 开发者肌肉记忆第一强。当前**完全没有**（`grep` 全站 0 处 ⌘S）。需 `preventDefault` 阻止浏览器「保存网页」 |
| `⌘/Ctrl + Enter` | 试跑 / 发送请求 | 编辑器、运行面板、聊天输入 | **已有先例**：`nl2data/page.tsx:413`、`db-api-editor/[id]/page.tsx:1702`、`OrchestrationEditor.tsx:2248`。补齐到 `MockRunPanel`、`api-client` 运行区即可统一 |
| `⌘/Ctrl + K` | 唤出命令面板（跳页面/跳接口/执行动作） | 全局 | 工作台效率核心。**注意：**与 Chrome「⌘K 聚焦地址栏搜索」冲突——但**网页内 `preventDefault` 可拦截**；与部分中文输入法（拼音候选）无冲突（输入法优先吃按键，只在非输入焦点时触发）。**必须在 `document` 层判断焦点不在 `input/textarea/contenteditable` 时才响应**，否则会打断打字 |
| `Esc` | 关闭浮层 / 清空搜索框 | 浮层内；搜索框聚焦时 | 关闭已由 `useEscClose` 覆盖；**搜索框内 Esc 清空**（当前无，`page.tsx:273` 搜索框无 Esc 处理） |
| `↑ ↓` | 列表/菜单/分段控件内移动 | 复合组件内 | 见 §3.5 |

**明确不配快捷键**（并说明为何）：
- **删除**：不可逆操作**绝不给单键**，否则误触代价过高。只走「点击 → 确认」。
- **切换启用/禁用**：低频、且有视觉开关可点，配快捷键收益低。
- **视图切换（design/run/dep）**：已有鼠标一键可达，且用数字键 `1/2/3` 会与表单输入冲突（在输入框里按 1 会触发切换），得不偿失。
- **`⌘Enter` 之外的修饰键组合**：`⌘Shift+X` 之类记忆成本 > 收益，工作台里属于噪音。

**冲突处理硬规则**：所有全局快捷键都在 keydown 里先判断 `target` 是否为 `INPUT/TEXTAREA/contenteditable`，**是则让位**（`⌘Enter` 是例外——它就是输入框内的提交键）。

---

## 4. 状态设计规范（四态一体）

**目标**：把 §1.3 里的「≥9 套空态 / 5 套 toast / ≥8 种错误」收敛为**一套结构、四态一组**。所有状态用同一容器骨架，**切换时不改变布局高度**。

### 4.1 空态（统一结构）

**结构固定为三段：`图标 + 一句话 + 一个动作`。**

```
┌───────────────────────────────┐
│          [ 28–34px 图标 ]      │   icon：--text-tertiary，桌面用 tokens 里的图标
│      主文案（strong, 15px）    │   一句话说清「这里是什么、为什么空」
│   副文案（13px, --text-tertiary）│   补充如何产生数据
│        [ 主操作按钮 ]           │   唯一主动作（--control-primary-bg）
└───────────────────────────────┘
```

**两种空态必须区分**（文案与动作都不同）：

| | 无数据（首次） | 无搜索结果 |
|---|---|---|
| 触发 | 集合本身为空 | 有数据但过滤后为空 |
| 图标 | 领域图标（如 Box / Database） | **搜索图标**（如 SearchX） |
| 主文案 | 「还没有 Mock 接口」 | 「没有匹配「{关键词}」的接口」 |
| 副文案 | 「新建一个接口，几秒钟就能跑起来。」 | 「试试换个关键词，或清除筛选条件。」 |
| 动作 | **新建接口**（主按钮） | **清除筛选**（次按钮，`btn-secondary`） |

**现状**：只有 `page.tsx:295` 用一句话区分了两种文案，其余 9 套要么没有图标、要么没有动作。修复＝把 `page.tsx` 内联 `<p>` 换成统一 `<EmptyState variant="no-data" | "no-results" />`，其余 9 处 CSS 类删除。

**容器高度**：列表空态的最小高度 = 该列表**已加载 3 行**的高度，保证空态与有数据切换时**不跳**。

### 4.2 加载态（骨架优先）

**决策树**：

```
数据在加载
├─ 结构已知（列表 / 表单 / 表格 / 卡片）──► 骨架屏（Skeleton）
│    └─ 渲染 3–5 行灰块，尺寸 = 真实行高（--row-height-default:32px 等）
└─ 结构未知 或 时长不可知（>1s 的提交、外部调用试跑）──► 转圈 + 文字
     └─ 例：试跑请求、AI 生成 SQL、导出
```

**细则**：
1. **骨架 = 灰块，不做 shimmer 流光**（克制动效原则；若做，时长 ≥1.2s 且 `prefers-reduced-motion` 下静止）。
2. **骨架必须与真实内容同尺寸、同间距**——用同一套 layout 常量（`--row-height-*`、`--space-*`），而不是各写各的 `padding`。这是「不跳」的关键。
3. **转圈统一为 `<Spinner size>` 组件**，关键帧 `@keyframes forge-spin` 进**全局 CSS 唯一一份**，删除 §1.3③ 的 5 处重复（含 4 处 `dangerouslySetInnerHTML`）。
4. **按钮内加载**：按钮文案换「保存中…」，**宽度不收缩**（现状 `page.tsx:413` 直接改文字，`saving ? '保存中…' : '保存配置'` 会改变按钮宽度 → 轻微跳动，用 `min-width` 锁住）。**按钮 disabled 但同时给 `aria-busy`**，读屏器才知道是「忙碌」而非「不可用」。
5. **首屏**：`page.tsx:250` 的整页转圈改为**页头 + 列表骨架**，让用户先看到界面骨架（感知更快）。
6. **避免布局跳动**：加载容器**始终占位**（`min-height`），从「加载→有数据→空→错误」切换时高度由容器稳定值决定。

### 4.3 错误态（三类分流）

| 类型 | 定义 | 呈现位置 | 是否打断 | 是否自动消失 | 例（本项目） |
|---|---|---|---|---|---|
| **A · 可重试的临时失败** | 网络抖动、超时、5xx、请求被中断 | **页面级 `ErrorBanner`（常驻）** + 重试按钮 | 否（不遮内容） | **否**，直到用户重试成功或手动关 | `page.tsx:67` 获取接口列表失败、`:90` 加载详情失败、`:208` 切换状态失败 |
| **B · 需要用户修正的校验失败** | 表单字段不合法、后端 4xx 校验（如路径重复） | **行内**，紧贴出错字段下方，`aria-describedby` 关联字段；**字段 `aria-invalid="true"`** | 否 | **否** | `api-client/page.tsx:422` JSON 格式有误、`ErrorDialog` 里的「接口路径已存在」（**应下沉到对应字段**） |
| **C · 不可恢复的系统错误** | 权限不足、会话失效、服务器不可用 | **模态 `ErrorDialog`** | **是** | 否（需用户「知道了」） | 认证失败、致命 5xx |

**现状问题与修复**：
- 现在 A、B 两类**都走 3 秒 toast**（§1.3④）→ **A 改成常驻 banner**，**B 改成行内**。
- `ErrorDialog` 目前承载了「后端路径重复」（B 类）——**B 类应回到字段旁**，`ErrorDialog` 只留 C 类。
- 三类都需 **`role="alert"`（C 类打断用 `aria-live="assertive"`，A/B 用 `role="status"` polite）**。全站当前 **0 处 `role="alert"`**。
- **这构成一个对屏幕阅读器用户「等于静默失败」的复合缺口**：全站 `role="alert"` **0 处**、`role="status"` **仅 1 处**（`api-forward/page.tsx:1155`），且错误出现时**不伴随任何焦点转移**——错误信息既不进入无障碍树，也没有把用户带到出错位置。视觉用户看到红色提示、键盘用户能 Tab 过去，**屏幕阅读器用户则完全收不到**。三类错误的 `role` 取值与「是否转移焦点」是本节的硬要求，不可省略。
- **Banner 文案公式**：`发生了什么 + 可以怎么办`。例：「获取接口列表失败（网络超时）。[重试]」（而非光秃秃的「获取接口列表失败」）。

### 4.4 轻提示（Toast，统一浮层卡片）

**统一规格**（一套 CSS，删除另 4 套）：

```
位置：右下（bottom/right = --space-10: 40px），与既有习惯一致
层级：z-index: var(--z-toast) /* 700 */  ← 不再写死 1000
宽度：min 240px / max 380px，单行省略、多行展开
结构：[图标] 文案 ······ [动作(可选)] [关闭×]
动画：进入 slide-up 180ms ease-out-quart；prefers-reduced-motion 下改为淡入
```

**行为规则**：

| 规则 | 规定 | 理由 |
|---|---|---|
| 自动消失 | **3s**（成功/信息类） | 简短确认不占注意 |
| 破坏性操作结果 | **不自动消失**，必须带「撤销」或「关闭」 | 删除不可逆，3 秒来不及反应 |
| 同一时刻上限 | **最多 3 条**，超出则**最旧的先出队**；堆叠间距 `--space-4` | 防刷屏；超过 3 条说明该用 banner 而非 toast |
| 相同文案去重 | 3s 内重复触发**只刷新计时**，不新开一条 | 连点保存不该产生 5 条「成功」 |
| 悬停/聚焦 | **暂停计时** | 用户要读时不能跑掉 |
| 语义 | **成功/信息 → `role="status" aria-live="polite"`；失败 → `role="alert" aria-live="assertive"`** | 现状错误也用 polite（§1.3②）→ 需改 |
| 读屏兼容 | 容器常驻于 DOM（`aria-live` 区域先建后填），而非 `toast &&` 条件渲染 | 条件渲染时 live region 首次插入往往**不被播报**。这是现状 `page.tsx:470` 的隐患 |
| 交互 | 每条 toast 内**至少一个可操作元素**（关闭按钮），键盘可 Tab、Esc 关闭 | 保证纯键盘也能收掉 |

**与 `z-index` 的冲突**：命令面板用 `--z-command:900` > toast `--z-toast:700`，因此**命令面板打开时 toast 在其下层**，符合预期（命令面板是当前焦点任务）。前提是**先删掉 globals.css:872 的 `z-index:1000` 硬编码**。

---

## 5. 信息架构与主链路

### 5.1 全站 IA（现状映射）

```
Forge / API Studio
├─ 主菜单
│  ├─ Mock 接口      /                ← Mock 工作台（左列表 + 右配置/试跑/依赖）
│  ├─ API 接入       /api-client
│  ├─ DB API         /db-api ──► /db-api-editor/[id]  （SQL 编写/预览）
│  ├─ NL2DATA        /nl2data
│  ├─ API 编排       /api-forward     （@xyflow 画布 + 节点配置抽屉 + 试运行抽屉）
│  ├─ 定时任务       /scheduled-tasks
│  ├─ 正式接口       /official-api ──► /official-api/[id]（详情 + QPS/趋势图）
│  └─ 调用追踪       /official-trace  （列表 + CallDetailDrawer + AI 诊断）
└─ 系统配置
   ├─ 模型管理       /model-management
   └─ 数据库实例     /database-instances ──► /database-instances/metrics
```

**IA 层面的两个建议（P2）**：
1. **「调用追踪」与「正式接口」高度耦合**（追踪页可按正式接口跳转、正式接口详情有调用记录）——考虑把追踪作为正式接口详情的一个 tab，而非独立一级条目，减少「同一个接口在两个地方出现」的认知负担。**需产品确认**。
2. 侧栏 10 项 + 两个分组标题，在 1440×900 下不滚动即见底，**可接受**；但「主菜单 / 系统配置」的分组标题用的是 inline style + `--color-text-muted`（`Sidebar.tsx:68/88`），实现时应改用语义令牌。

### 5.2 主链 1 · 新建 Mock 接口 → 配置 → 试跑 → 保存

```
[列表页]
  │ 点击/Enter「新建接口」(page.tsx:267)
  ▼
[编辑器打开 · design 视图]  URL: /?new=1
  │ 即时反馈：主面板标题变「新建 Mock 接口」，三个 tab 中「运行调试/依赖关系」置灰(page.tsx:405/408)
  ▼
[填配置]  ← 断点①：Tab 顺序穿过 10 个侧栏链接（无 skip-link）
  │ 即时反馈：要求——焦点环可见；字段级校验即时（B 类行内）
  ▼
[切到 run 视图]  ← 断点②：三按钮无 tablist 语义，读屏器不知当下在哪
  │ 即时反馈：要求——aria-selected 播报「运行调试，已选中」
  ▼
[点「发送请求」/ ⌘↵]
  │ 加载：>1s 未知时长 → 转圈（§4.2）
  │ 失败回退：请求失败 → A 类常驻 banner + [重试]，不清空已填参数
  ▼
[查看响应]
  ▼
[点「保存配置」/ ⌘S]
  │ 加载：按钮锁宽 +「保存中…」+ aria-busy
  │ 失败回退：
  │   ├─ 校验失败(B) → 行内定位到冲突字段，焦点移到该字段
  │   └─ 系统错误(C) → ErrorDialog 模态
  ▼
[保存成功] → 现状：直接 closeEditor() 回列表 + 3s toast(page.tsx:157/170/188)
        └ 建议：**不自动关闭**，改为顶部一行「已保存 · 12:03」+ 保留上下文，让用户能继续试跑
```

**最关键回退**：**保存失败时绝不清空用户输入**。现状 `handleSave` 的 catch 只 `setSaveError`，没有清空，✅ 正确。

### 5.3 主链 2 · 调试接口（多步骤、含 try-run）

```
[选中接口] → design 视图
  │ 「我现在在哪」：面板标题(名+分组) + 视图 tab（需修语义）
  ▼
[改配置] → isDirty=true
  │ 「上一步/下一步」：要求——视图切换进 URL(?view=run) 进历史，浏览器后退可回 design
  │ 未保存提示：状态点/文字「未保存修改」（api-forward 已有 .dirtyIndicator，page.tsx 无）
  ▼
[试跑] → run 视图 → 发送请求
  │ 即时反馈：响应区先骨架/转圈，再结果
  │ 失败回退：A 类 banner + 重试，保留参数
  ▼
[根据结果改回 design] ... 循环 ...
  ▼
[保存] → 见主链 1 结尾
```

**三个问题的答案（要求达到的状态）**：
- **我在哪** → 视图 tab 有 `aria-selected` + 视觉高亮 + 面板标题带接口名；编辑中显式「未保存」。
- **上一步** → 视图状态进 URL 历史；`Esc`/后退可退回上一视图（非直接丢弃）。
- **下一步该做什么** → 空态/结果区给出**唯一明确动作**（「发送请求」「保存配置」），按钮文案即指令。

### 5.4 主链 3 · 查看调用失败并定位原因

```
[调用追踪列表] /official-trace  ← 断点：进入页需 Tab 穿侧栏（skip-link）
  │ 支持按状态码/时间过滤（official-api/[id] 已有 aria-pressed 过滤，可复用）
  ▼
[点某条失败调用] → CallDetailDrawer 打开
  │ 即时反馈：抽屉显示 method / path / statusCode / 耗时 / 匹配情况(CallDetailDrawer.tsx:213-226)
  │ 关键：断开断点——抽屉**无 role=dialog / 无焦点陷阱 / 无焦点归还**(§3.4)
  ▼
[看 span 明细] → 定位到失败 span
  ▼
[「AI 排查」] → AiDiagnoseDialog（role=dialog aria-modal+初始聚焦 ✅，但 Esc 由 useEscClose 提供）
  │ 加载：running 时转圈，且**不可 Esc 关闭**（locked）——现状符合规范 ✅
  │ 失败回退：诊断失败 → 模态内行内错误 + 重试
  ▼
[跳转来源接口] → /db-api?edit=… 或 /
```

**这条链最有价值的改进**：抽屉打开后，「失败原因」要**首屏可见**，不要藏在 span 展开里。当前 `CallDetailDrawer` 展示的是元信息，失败定位需用户自己找。

---

## 6. 响应式与触控

**主战场**：1440×900（工作台按 `--layout-content-max: 1680px` 设计，1440 是设计基准）。**桌面优先，不做移动端重构。**

### 6.1 断点策略

| 断点 | 目标 | 布局变化 |
|---|---|---|
| **≥1441px** | 大屏 | 三栏全开（侧栏 208 + 列表 288 + 主区） |
| **1280–1440px**（基准） | 标准 | 三栏全开，侧栏可折叠（`--layout-sidebar-width-collapsed:52px`） |
| **1024–1279px** | 窄桌面/横屏平板 | **收起详情列**，改为**抽屉**（点行 → 从右滑出）；主列表保持 |
| **768–1023px** | 平板竖屏 | 侧栏**折叠为图标条**（52px）；列表与详情**二选一全屏切换**（列表 ↔ 抽屉全宽） |
| **<768px** | 窄屏/手机 | **不做完整体验**：仅保证「只读浏览 + 单任务」可用；复杂配置页给「建议在更大屏幕操作」提示 |

**现状**：现有 `@media` 离散且不统一——`globals.css:741` 用 `960px`，`scheduled-tasks:1075` 用 `1180px`，`database-instances:988` 用 `1280px`/`:997` 用 `820px`。→ **建议统一为 1280 / 1024 / 768 三档**（令牌化：`--bp-lg/md/sm`）。

### 6.2 必须让位的区域（窄屏优先级）

1. **侧栏**：第一让位。1024 以下折成图标条（52px），768 以下收进「☰」抽屉。图标条状态**必须有 tooltip + `aria-label`**（当前 `Sidebar.tsx:74-82` 的 Link 有文字 span，折叠后文字需 `sr-only` 保留可访问名）。
2. **详情抽屉 / 第三栏**：第二让位。1280 以下从「常驻第三栏」变「按需抽屉」。
3. **双栏编辑器**（api-forward / nl2data / db-api-editor 的左右分栏）：第三让位。1024 以下**上下堆叠**，且**可折叠其中一栏**。
4. **绝不牺牲的**：主操作按钮（保存/发送）、当前状态指示。

### 6.3 触控目标

- **`--control-touch-min: 44px`**（tokens.css:403）已在令牌里，但**当前应用大量严格触控目标在 20–32px**：`--control-height-xs:20px`、`--control-height-sm:24px`、`.btn-sm{padding:4px 10px}`（globals.css:306）、`.groupVarsBtn{22×22}`（page.module.css:126）、`.status-toggle{36×20}`（globals.css:528）。
- **规则**：
  - **仅粗指针（`@media (pointer: coarse)`）** 下，把交互目标**视觉尺寸不动、命中区扩到 ≥44×44**（用透明 `::after` 或 `padding` 撑开），避免桌面密度被破坏。**不要无差别把所有按钮撑到 44px**——那会毁掉工作台的信息密度（开发者的核心诉求）。
  - **关键动作**（保存、发送、删除）在触控下也应有 ≥44px 命中区。
- **hover 不可作为唯一信息源**（§2 P-6）：触控无 hover，所有「悬停才有」的操作/提示都要有**常驻或聚焦可触发**的等价入口。

### 6.4 【明确声明】

> **我没有做移动端的完整验证。** 本节的断点与阈值是基于 `tokens.css` 布局令牌、各页已有 `@media` 与网格定义**推导**出的策略，**未在真机/模拟器上验证**。窄屏（<768px）的可用性属于**未验证**状态；若产品需要移动端承诺，需要单独一轮真机走查。

---

## 7. 无障碍验收清单（目标 WCAG 2.2 AA）

每条都可勾选、可验证。**验证方法**列。建议在 `tests/` 增加 `axe` 自动检查（**属新增依赖，需授权，见 §9**），但**多数条目仍需人工键盘走查**。

### 7.1 可聚焦与焦点可见（对应 §3）

- [ ] **F-1** 全站任意可聚焦元素，键盘聚焦时**焦点环可见**。验证：`Tab` 逐一遍历每个页面，肉眼确认（含明暗主题）。**当前：不通过**（24 处 `outline:none`）。
- [ ] **F-2** 焦点环对相邻背景 **≥3:1**。验证：取 `--focus-ring` 与所在 `--surface-*` 计算对比度，或截图像素取样。
- [ ] **F-3** **无焦点陷阱泄漏**：对话框内 `Tab` 循环不逃逸。验证：打开每个对话框，连续 `Tab` 20 次，焦点始终在内。**当前：`ConfirmDialog`/`UnsavedChangesDialog`/`ErrorDialog`/`CallDetailDrawer` 不通过**。
- [ ] **F-4** 对话框 `Esc` 关闭（提交中除外）。验证：同上。
- [ ] **F-5** 对话框关闭后**焦点归还触发元素**。验证：记录触发按钮，打开→Esc→确认焦点回到它。
- [ ] **F-6** 无正 `tabIndex`（`>0`）。验证：`grep 'tabIndex={' src` 人工审。
- [ ] **F-7** 每页有 **skip-link** 且可用。验证：页面加载后按一次 `Tab`，应出现「跳到主内容」。**当前：不通过**（`layout.tsx` 未使用 `.skip-link`）。

### 7.2 键盘操作（对应 §3.5、§5）

- [ ] **K-1** 所有功能**纯键盘可完成**（含新建/编辑/试跑/保存/删除）。验证：拔掉鼠标走一遍主链 1。
- [ ] **K-2** 分段控件方向键 + Home/End。验证：聚焦 tab 后按 `←`/`→`/`Home`/`End`。
- [ ] **K-3** 列表 roving tabindex + ↑↓。验证：聚焦列表后按 `↑`/`↓`。
- [ ] **K-4** 开关 Space 切换且播报状态。验证：聚焦开关，按 `Space`，读屏器应播报「开/关」。
- [ ] **K-5** 搜索框 `Esc` 清空。验证：输入后按 `Esc`。
- [ ] **K-6** 快捷键不与输入框打架。验证：在输入框内按 `⌘K`/`⌘S`，确认不触发全局动作（`⌘Enter` 除外）。

### 7.3 名称·角色·值（对应 §1.1 的 role 空洞）

- [ ] **A-1** 每个图标按钮有可访问名。验证：读屏器或 `axe`「button-name」。**当前**：`.groupVarsBtn`（page.tsx:314，仅 title）、`.status-toggle`（page.tsx:336，仅 title）、`CallDetailDrawer` 关闭按钮有 `aria-label`（✅ `CallDetailDrawer.tsx:228`）。**部分不通过**。
- [ ] **A-2** 开关用 `role="switch"` + `aria-checked`。**当前**：仅 1 处合规（`database-instances/metrics/page.tsx:936`）。
- [ ] **A-3** 分段控件用 `role="tablist"`/`tab` + `aria-selected`。**当前**：`page.tsx` 不通过。
- [ ] **A-4** 当前导航项 `aria-current="page"`。**当前**：不通过（`Sidebar.tsx` 无）。
- [ ] **A-5** 折叠控件 `aria-expanded`。**当前**：`page.tsx:300` 分组头不通过。
- [ ] **A-6** 每个对话框 `role="dialog"` + `aria-modal` + `aria-labelledby`。**当前**：`ConfirmDialog`/`UnsavedChangesDialog`/`ErrorDialog` 不通过。
- [ ] **A-7** 图片/图标装饰性内容 `aria-hidden`。**当前**：多数 Icons 无处理，需核查。**【未证实】**

### 7.4 动态内容播报

- [ ] **L-1** toast 有 live region，成功用 polite、失败用 assertive。**当前**：仅 api-forward ✅，其余 4 处 ✗。
- [ ] **L-2** live region **常驻 DOM**，非条件渲染。**当前**：`page.tsx:470` 条件渲染，**需改**。
- [ ] **L-3** 加载/保存状态用 `aria-busy` 播报。**当前**：无。
- [ ] **L-4** 错误以 `role="alert"` 播报。**当前**：全站 0 处。

### 7.5 视觉与感知

- [ ] **V-1** 文本对比 ≥4.5:1，大字 ≥3:1。验证：`axe`「color-contrast」+ 抽查。**注意**：目标色板（tokens.css）的 `--text-tertiary` 明色为 5.86:1 ✅ 达标；而**运行时现状 `globals.css` 的 `--color-text-muted:#94a3b8` 对白仅 ≈2.6:1，不达标**——实现时须替换为令牌色。
- [ ] **V-2** 非文本（边框、图标、焦点环、状态色）≥3:1。验证：像素取样。
- [ ] **V-3** **不靠颜色单独传达信息**（如启用/禁用不能只靠红绿）。验证：灰度模式下检查。**当前**：`.status-toggle` 仅靠颜色+位置，建议补图标。
- [ ] **V-4** **200% 缩放**下无内容丢失/重叠。验证：浏览器缩放到 200% 走查（WCAG 1.4.4）。
- [ ] **V-5** **`prefers-reduced-motion` 生效**。验证：OS 开启减少动效后刷新，动画应静止/淡入。**当前：不通过**（src 内 0 处）。
- [ ] **V-6** 强制色彩模式（Windows 高对比）下可用。验证：系统开启高对比。**【未证实】**

---

## 8. 优先级与分批

### P0 — 不修就是缺陷（建议本批次必须完成）

| # | 修什么 | 为什么现在是问题 | 验收标准 |
|---|---|---|---|
| P0-1 | 逐条处置 24 处 `outline: none`（§3.3），补齐 `:focus-visible` 焦点环 | 键盘用户**完全看不到焦点**，主链断在第 3 步 | F-1、F-2 通过；§3.3 表内 24 条全部处置 |
| P0-2 | 为 `ConfirmDialog`/`UnsavedChangesDialog`/`ErrorDialog` 加 `role/aria-modal`+焦点陷阱+初始聚焦+Esc+焦点归还 | 这三个是**删除/覆盖/保存失败**的必经弹窗，键盘完全不可用 | F-3、F-4、F-5、A-6 通过 |
| P0-3 | `page.tsx` 分组头改真 `<button aria-expanded>` | 键盘**无法展开/收起分组**，列表不可用 | K-1 通过；A-5 通过 |
| P0-4 | toast 统一为 1 套（§4.4），加 live region（成功 polite / 失败 assertive），容器常驻 DOM | 5 套并存；错误提示读屏器收不到；`z-index:1000` 会压住未来的命令面板 | L-1、L-2 通过 |
| P0-5 | 错误三类分流（§4.3）：A 类改常驻 banner + 重试；B 类改字段行内 | 校验失败/网络失败都用 3s toast，**用户看不清、无法重试** | §4.3 三类各有稳定实现；api-client:422、page.tsx:67/90/208 不再用 toast |
| P0-6 | 加载态改骨架屏（列表/表单），关键帧收敛为全局唯一 `forge-spin` | 转圈导致**布局跳动**；5 处关键帧重复含 4 处 `dangerouslySetInnerHTML` | §4.2；切换四态时列表高度不变（手测） |

### P1 — 明显提升效率

| # | 修什么 | 为什么 | 验收 |
|---|---|---|---|
| P1-1 | 加 skip-link（`layout.tsx`），`<main id tabIndex={-1}>` | 每次省 10 次 Tab | F-7 通过 |
| P1-2 | 分段控件/`page.tsx` 三视图改真 tablist + 方向键 + Home/End；视图进 URL | 解决「我在哪/上一步」 | K-2 通过；视图状态可后退 |
| P1-3 | 列表 roving tabindex + ↑↓ + Enter/Space | 长列表 Tab 爆炸；Space 无效 | K-3 通过 |
| P1-4 | `.status-toggle` 用 `role="switch"`+`aria-checked`+可访问名 | 读屏器不知开关状态 | A-1、A-2、K-4 通过 |
| P1-5 | 空态统一为 `<EmptyState>`，区分「无数据/无搜索结果」 | ≥9 套并存，多数无动作 | §4.1；`page.tsx:293` 内联样式删除 |
| P1-6 | 加键盘快捷键：`⌘S` 保存、`⌘Enter` 试跑、`⌘K` 命令面板、搜索框 `Esc` 清空 | 开发者高频诉求；⌘Enter 已有先例可统一 | K-6 通过；快捷键在输入框内让位 |
| P1-7 | 全部对话框背景加 `inert`/`aria-hidden` | 读屏器会读到被遮挡内容 | L-1 相关；Tab 不逃逸 |
| P1-8 | 保存成功**不自动关闭编辑器**，改为顶部状态条 | 多步骤调试时丢失上下文 | 主链 1 结尾行为变更 |

### P2 — 打磨

| # | 修什么 | 为什么 | 验收 |
|---|---|---|---|
| P2-1 | 危险操作结果改「即时生效 + 5–10s 撤销」（需后端软删） | 3s toast 对不可逆操作不够 | §2 P-3；**跨端协作，见 §9** |
| P2-2 | 触控命中区扩到 44px（仅 `pointer:coarse`） | 平板可用性 | §6.3 |
| P2-3 | `aria-current="page"` 上侧栏；`aria-busy` 上加载按钮 | 语义补全 | A-4、L-3 通过 |
| P2-4 | 抽屉内「失败原因」首屏可见（调用追踪主链） | 减少一次展开 | §5.4 |
| P2-5 | 统一响应式断点为 1280/1024/768 三档 | 现状 960/1180/1280/820 四套 | §6.1 |
| P2-6 | 侧栏分组标题、`Sidebar.tsx` 内联样式换令牌；`aria-hidden` 装饰图标 | 视觉一致 + 语义 | A-7 部分 |
| P2-7 | IA 建议：调用追踪并入正式接口详情 tab | 减少重复入口 | **需产品确认** |

---

## 9. 未做与已知取舍

**明确未做的事（诚实边界）**：

1. **未修改任何 `src/` 代码**——**本次任务范围为纯设计交付**（`src/` 下 103 个文件 SHA-256 与基线一致，可用 `design-system/verify-no-code-change.sh` 复核）。因此 §8 的 P0/P1/P2 全部为**设计建议**，不在本次范围内执行；文档中出现的「实现时」「实现方须知」均指后续落地方按此施工，而非本方案的待办。
2. **未运行应用做真机验证**。所有「视觉是否真的可见/对比度是否真的达标」结论均为**静态代码推导**；`FlowCanvas` 画布节点的键盘可达性、`official-api/[id]` 抽屉焦点行为、`role=tablist` 的方向键，均标注 **【未证实】**，需运行时确认。
3. **未做移动端完整验证**（§6.4）。窄屏策略是推导，非实测。
4. **未做色盲仿真/高对比模式验证**（V-6）。属后续实现阶段需补的验证项。
5. **未覆盖全部二级路由的每个分支**。重点核验了 Mock 工作台、api-forward、scheduled-tasks、official-*、nl2data、database-instances 的状态与键盘；`api-client`、`model-management`、`db-api` 的细节以 grep 佐证为主。

**已知取舍**：

1. **样式统一 vs 视觉回归风险**：把空态从 9 套收敛为 1 套、toast 从 5 套收敛为 1 套，会引入**明显的视觉变更**（例如 scheduled-tasks 的虚线渐变空态会消失）。**分工边界**：本方案**只规定行为与文案规则**（何时出现、同屏几条、是否自动消失、`role` 取 `status` 还是 `alert`），**具体视觉结构由视觉同事定义**；两处的交界见 §4.1（空态三段结构）与 §4.4（toast 卡片规格）。统一性收益大于局部视觉损失，属**有意为之**。
2. **`prefers-reduced-motion` 全局兜底（`tokens.css:522`）会一次性关掉所有动画**。若某些动效是**必要反馈**（如 toast 出现），应改为「淡入」而非「消失」，避免用户以为没反应。
3. **快捷键 `⌘K` 有平台差异**：Windows 用 `Ctrl+K`，编码时须 `e.metaKey || e.ctrlKey`，与现有 `nl2data:413` 的写法一致。
4. **`⌘S` 与浏览器「保存网页」冲突**：可在网页内 `preventDefault` 拦截，但当焦点在浏览器 UI 上时拦不住——**这是可接受的**，属于平台行为。
5. **“删除可撤销”依赖后端软删除**：本方案只能定义交互与文案；**若后端不支持，P2-1 无法落地**。这是**必须与 team-lead / 后端确认**的协作项。
6. **焦点环用 `--focus-ring-shadow` 时的 1px 内间隙色差**（§3.1 第 5 点）——**未验证**，若视觉上可辨，需改用 `--surface-canvas` 版影子。
7. **`inert` 属性的浏览器要求**：非基线极老的浏览器不支持；项目要求 Next 16 / React 19，**推断目标浏览器均支持**，但**【未证实】**。
8. **未新增任何依赖**。若后续要加 `axe-core` 自动化检查，属新依赖，需单独授权。

---

### 附：本方案引用的既有基建（建议复用，不要重写）

| 能力 | 现有实现 | 评价 |
|---|---|---|
| Esc 关闭（含提交中锁定） | `src/hooks/use-esc-close.ts` | ✅ 已有，直接复用 |
| 未保存守卫（beforeunload + popstate） | `src/hooks/use-unsaved-changes-guard.ts`（210 行） | ✅ 质量高，保留 |
| 焦点陷阱 + 归还 | `src/components/orchestration/NodeConfigDrawer.tsx` | ✅ **提炼为 `<DialogShell>` 推广到全站** |
| 键盘下拉选择 | `src/components/FormSelect.tsx` | ✅ 补 Home/End 即可 |
| 规范开关 | `database-instances/metrics/page.tsx:936` | ✅ 提炼为 `<Switch>` |
| 应用内确认框 | `src/components/ConfirmDialog.tsx` | ⚠️ 结构对，缺 a11y（P0-2） |
