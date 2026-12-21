---
name: apiforge
sources:
  - frontend/design-system/tokens.css
---

# apiforge

Forge 设计系统 v2.1 的机器可读形式。来源是 `frontend/design-system/tokens.css`（OKLCH 定义）。导入脚本不识别 OKLCH，颜色一节由人工补写：值取自源文件每个令牌旁标注的 sRGB 十六进制注释；源文件没有注释的 19 个值（方法色 patch/delete、代码语法色、状态浅底与描边）按 OKLCH → sRGB 换算得到，换算脚本对 33 个带注释的值全部复现一致。

## Colors

| Token | Value | Use |
| --- | --- | --- |
| `--forge-ink-0` | `#FFFFFF` | 纯白，表面默认 / 抬升 |
| `--forge-ink-25` | `#FBFCFE` | 主按钮文字、反色文字 |
| `--forge-ink-50` | `#F6F8FA` | 画布底色、内嵌表面 |
| `--forge-ink-100` | `#EFF2F6` | 下沉表面、悬停底、中性徽章底 |
| `--forge-ink-150` | `#E6EAEF` | 发丝分隔线、按下底 |
| `--forge-ink-200` | `#DBE0E6` | 卡片轮廓 |
| `--forge-ink-300` | `#C5CBD2` | 面板与次级按钮描边、滚动条 |
| `--forge-ink-400` | `#868D95` | 输入框轮廓（3.36:1）、禁用文字 |
| `--forge-ink-500` | `#5D666F` | 第三档文字（5.86:1）、强调描边 |
| `--forge-ink-600` | `#434B54` | 第二档文字（8.81:1） |
| `--forge-ink-700` | `#30363E` | 反色描边 |
| `--forge-ink-800` | `#20262C` | 主按钮悬停底 |
| `--forge-ink-900` | `#151A20` | 第一档文字（17.51:1）、主按钮底 |
| `--forge-ink-950` | `#090D11` | 主按钮按下底 |
| `--forge-brand-50` | `#EDF4FD` | 品牌浅底：选中项、当前步骤 |
| `--forge-brand-100` | `#DCE9F9` | 品牌浅底悬停 |
| `--forge-brand-200` | `#C0D7F2` | 品牌描边 |
| `--forge-brand-300` | `#97BBE4` | 深色主题品牌文字（浅色稿不用） |
| `--forge-brand-400` | `#6C99CB` | 深色主题品牌色（浅色稿不用） |
| `--forge-brand-500` | `#386BA3` | 焦点环、GET 方法色 |
| `--forge-brand-600` | `#255487` | 品牌色：可点击 / 当前选中 / 链接（7.76:1） |
| `--forge-brand-700` | `#17416C` | 品牌悬停 |
| `--forge-success-500` | `#2A8558` | 成功实色、POST 方法色 |
| `--forge-success-600` | `#186B45` | 成功文字（6.49:1） |
| `--forge-success-subtle` | `#E9F8EE` | 成功浅底（换算值） |
| `--forge-success-border` | `#C0E1CC` | 成功描边（换算值） |
| `--forge-warning-500` | `#B3782E` | 警示实色、PUT 方法色 |
| `--forge-warning-600` | `#8A560C` | 警示文字（6.15:1） |
| `--forge-warning-subtle` | `#FEF1E4` | 警示浅底（换算值） |
| `--forge-warning-border` | `#EED2B5` | 警示描边（换算值） |
| `--forge-danger-500` | `#C84341` | 危险实色 |
| `--forge-danger-600` | `#A82D2E` | 危险文字（6.81:1） |
| `--forge-danger-subtle` | `#FFEFED` | 危险浅底（换算值） |
| `--forge-danger-border` | `#F4CDC9` | 危险描边（换算值） |
| `--forge-info-500` | `#31779B` | 信息实色 |
| `--forge-info-600` | `#185C7D` | 信息文字（7.32:1） |
| `--forge-info-subtle` | `#E8F6FE` | 信息浅底（换算值） |
| `--forge-info-border` | `#BEDDF0` | 信息描边（换算值） |
| `--forge-method-patch` | `#6E529A` | PATCH 方法色（换算值） |
| `--forge-method-delete` | `#BB3B3A` | DELETE 方法色（换算值） |
| `--forge-code-bg` | `#0C1016` | 代码面底色（恒为深底） |
| `--forge-code-fg` | `#D3D8DE` | 代码默认文字（换算值） |
| `--forge-code-key` | `#9BC1ED` | 代码键名（换算值） |
| `--forge-code-string` | `#79D4A1` | 代码字符串（换算值） |
| `--forge-code-number` | `#EEBB5E` | 代码数字（换算值） |
| `--forge-code-keyword` | `#FB8D85` | 代码关键字（换算值） |
| `--forge-code-punct` | `#8D939A` | 代码标点（换算值） |
| `--forge-code-comment` | `#80878F` | 代码注释（换算值） |

## Fonts

| Token | Value | Use |
| --- | --- | --- |
| `--font-sans` | `system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI',                'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei',                'Noto Sans CJK SC', 'Source Han Sans SC', sans-serif` | 界面唯一字族：标题与正文共用，不引入外网字体 |
| `--font-mono` | `ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Monaco,                Consolas, 'Liberation Mono', 'Courier New', monospace` | 代码面、路径、数字列 |

## Spacing

| Token | Value | Use |
| --- | --- | --- |
| `--space-1` | `0.125rem` | 2px 徽章内边距 |
| `--space-2` | `0.25rem` | 4px 紧凑间距 |
| `--space-3` | `0.375rem` | 6px 行内元素间距 |
| `--space-4` | `0.5rem` | 8px 控件内边距 |
| `--space-5` | `0.75rem` | 12px 行间距 |
| `--space-6` | `1rem` | 16px 面板内边距 |
| `--space-7` | `1.25rem` | 20px 区块间距 |
| `--space-8` | `1.5rem` | 24px 分组间距 |
| `--space-9` | `2rem` | 32px 大区块 |
| `--space-10` | `2.5rem` | 40px |
| `--space-11` | `3rem` | 48px |
| `--space-12` | `4rem` | 64px |

## Radii

| Token | Value | Use |
| --- | --- | --- |
| `--radius-xs` | `2px` | 徽章、标签 |
| `--radius-sm` | `3px` | 小控件、行内代码 |
| `--radius-md` | `4px` | 按钮、输入框 |
| `--radius-lg` | `6px` | 卡片、面板 |
| `--radius-xl` | `8px` | 弹窗、大面板 |
| `--radius-full` | `9999px` | 仅开关滑块与状态圆点 |

## Usage

- **品牌钢蓝 `#255487` 只承担三类信号**：可点击的链接、当前选中项、焦点环。每个界面可见的品牌色用途不超过两处；表格行内操作用墨色文字按钮，不用蓝色链接。
- **主按钮是墨色实底**（`#151A20` 底 + `#FBFCFE` 字），不是品牌色实底。一个视图最多一个主按钮；破坏性动作用 `#A82D2E`，不与主按钮相邻。
- **颜色是信号不是装饰**：成功 `#186B45`、警示 `#8A560C`、危险 `#A82D2E`、信息 `#185C7D`，各配浅底与描边。来源类型等分类标签一律用中性描边徽章，不占颜色预算。
- **卡片不用阴影**，层级只靠描边（发丝线 / 轮廓 / 默认三档）与底色差；阴影只给真浮层（弹窗、轻提示、下拉）。
- **代码面恒为深底** `#0C1016`，语法色只用一套深底取值。
- **字号七档**：11 / 12 / 14 / 16 / 20 / 26 / 34px，正文 14px，页面主标题 26px，34px 只用于少量大数字。
- **字重三档**：400 / 500 / 600。中文不设负字距；11–13px 小字 `0.01–0.02em`；全大写标签 `0.06em`。
- **控件高度**：20 / 24 / 28 / 32 / 40px；行高 26 / 32 / 38px。表格用语义 `<table>`，数字列等宽 + `tabular-nums`。
- **浮层阶梯**：内联横幅 → 轻提示 → 抽屉 → 模态；能内联解决的不用浮层。
- **指标不用统计卡片**，用上下发丝线、竖线分隔的数据带；图表数据序列只用品牌钢蓝一个颜色，并附数据表替代。
