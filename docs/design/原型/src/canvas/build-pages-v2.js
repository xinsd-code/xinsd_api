/* ==========================================================================
   评审看板 v2 装配：33 页（17 路由 + 浮层态）/ 四段旅程 / 懒挂载 / 批注元信息
   与「APIForge-可交互原型.html」共用 src/shared 同一份界面源
   ========================================================================== */
(function () {
  window.AF_BOARD = { pages: [], groups: [], bounds: null };
  window.AF_CANVAS_BUILD = function (canvas) {
    const AF = window.AF, H = AF.h;
    const render = app => H.renderApp(app);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const pages = window.AF_BOARD.pages;
    let seq = 0;

    function mk(x, y, meta, setup) {
      seq += 1;
      meta.num = String(seq).padStart(2, '0');
      const el = canvas.addPage(x, y, 1440, 900, meta.title, '<div class="vd-host" style="width:100%;height:100%"></div>');
      el.classList.add('v2-page');
      const host = el.querySelector('.page-content > .vd-host');
      meta.el = el; meta.host = host; meta.x = x; meta.y = y; meta.w = 1440; meta.h = 900; meta.setup = setup; meta.mounted = false;
      meta.ensure = () => {
        if (meta.mounted) return;
        meta.mounted = true;
        try {
          const app = AF.mount(host, { live: false, static: true, route: meta.route, param: meta.param || null });
          if (setup) setup(app);
        } catch (e) {
          host.innerHTML = '<div style="padding:20px;font:12px/1.5 monospace;color:#A82D2E">装配失败：' + esc(e.message) + '</div>';
        }
        /* 浮层 setup 会 focus 输入框，把 overflow:hidden 的视口滚走；装配后归零 */
        const vp = document.getElementById('viewport');
        if (vp) { vp.scrollTop = 0; vp.scrollLeft = 0; }
        if (window.requestAnimationFrame) requestAnimationFrame(() => { if (vp) { vp.scrollTop = 0; vp.scrollLeft = 0; } });
      };
      /* 页框下方信息条 */
      const lab = el.querySelector('.page-label');
      const routeHash = '#' + meta.route + (meta.param ? '/' + meta.param : '');
      const t = meta.type === 'A' ? '<span class="ptag ptag--a">A 重设计</span>' : meta.type === 'B' ? '<span class="ptag ptag--b">B 换壳</span>' : '<span class="ptag ptag--layer">浮层</span>';
      const needs = meta.needs ? '<span class="ptag ptag--new">提案 · 需新增后端</span>' : '';
      const annCount = meta.issues && meta.issues.length ? '<span class="pann">● ' + meta.issues.length + ' 项改动批注</span>' : '';
      if (lab) {
        lab.className = 'page-meta';
        lab.innerHTML = '<span class="pnum">' + meta.num + '</span><span class="ptitle">' + esc(meta.title) + '</span><code class="proute">' + esc(routeHash) + '</code>' + t + needs + annCount +
          '<a class="popen" href="APIForge-可交互原型.html' + esc(routeHash) + '" target="_blank" rel="noopener">打开可交互版 ↗</a>';
      }
      if (meta.issues && meta.issues.length) {
        const ann = document.createElement('div');
        ann.className = 'page-ann';
        ann.innerHTML = '<b>v2 改动批注 · ' + meta.num + '</b><ul>' + meta.issues.map(i => '<li>' + esc(i) + '</li>').join('') + '</ul>';
        el.querySelector('.design-page').appendChild(ann);
      }
      meta.routeHash = routeHash;
      pages.push(meta);
      return meta;
    }

    /* ── 01 项目介绍 ── */
    canvas.addSection(40, '01 项目介绍');
    const t1 = canvas.addTitle(100, 84, 'API Forge 改版 · 评审看板 v2', { fontSize: 52, fontWeight: 700 });
    const d1 = canvas.addText(100, canvas.below(t1, 12), '面向产品经理与 Agent 的接口平台 · 第二轮改版设计稿。\nForge v2.1 品牌层 + Apple 工艺层；引导模式与专家模式并存。\n与「APIForge-可交互原型.html」同一份界面源（build.py 生成，单向改 src/）。', { fontSize: 15, maxWidth: 600 });
    const tgY = canvas.below(d1, 16);
    const g1 = canvas.addTag(100, tgY, 'Forge v2.1 + Apple 工艺层');
    const g2 = canvas.addTag(canvas.rightOf(g1, 8), tgY, '引导 / 专家双轨');
    const g3 = canvas.addTag(canvas.rightOf(g2, 8), tgY, '示例数据');
    const g4 = canvas.addTag(canvas.rightOf(g3, 8), tgY, '33 页 · 可跳可交互版');
    const cdY = canvas.below(g1, 24);
    const c1 = canvas.addContextCard(100, cdY, 330, null, 'v2 改了什么', '<ul><li>导航收为「常用 5 + 全部能力」折叠</li><li>工作台去重：接下来要做 / 草稿 / 最近上线</li><li>取数补回已有能力并重排空态</li><li>Agent 三步入闭环：状态驱动 + 验证连通 + 操作记录</li><li>动效 / 按压 / 44px 热区 / 浮层材质</li></ul>');
    const c2 = canvas.addContextCard(450, cdY, 330, null, '怎么看', '<ul><li>按 01 → 02 → 03 顺序；03 按四段旅程排</li><li>每页下方有编号、路由、类型徽章与「打开可交互版」</li><li>顶栏「批注」显示每页 v2 改动说明</li><li>「目录」可按组跳页，缩略图可点击定位</li></ul>');
    const c3 = canvas.addContextCard(800, cdY, 300, null, '覆盖范围', '<ul><li>33 页 = 17 个路由 + 16 个状态/浮层</li><li>A 重设计 14 组 · B 换壳 14 组 · 浮层 5 个</li><li>验收：1440 / 1280 / 1024 三档无页面级横向溢出</li><li>1024 侧栏收为 56px 图标轨</li></ul>');
    const c4 = canvas.addContextCard(1120, cdY, 320, null, '工艺层（只作用于交互）', '<ul><li>时长 100 / 160 / 200 / 260 / 320 / 400ms</li><li>主曲线 cubic-bezier(.32,.72,0,1)，按压 scale(.97)</li><li>浮层入场 translateY 8px + opacity；列表 40ms 步进</li><li>毛玻璃只给 ⌘K / Toast；卡片仍无阴影</li></ul>');
    const ntY = canvas.maxY([c1, c2, c3, c4], 26);
    const n1 = canvas.addNote(100, ntY, '视觉基线', '颜色是信号不是装饰：墨色主按钮、钢蓝只做选中与链接、卡片无阴影、代码面恒为深底；品牌层仍是 Forge v2.1，没有换肤。');
    const n2 = canvas.addNote(canvas.rightOf(n1, 20), ntY, '如实说明', '界面内全部为示例数据。「一句话生成草稿」标了「提案 · 需 AI 端点」；Agent「验证连通」可用现有 /api/agent/v1 组合，操作记录来自 audit_logs 的 agent_token_id。');
    const n3 = canvas.addNote(canvas.rightOf(n2, 20), ntY, '单一真源', '两份原型由 src/shared 与 build.py 生成；改一处同步两份。可交互版是行为真源，看板只做评审与导览。');

    /* ── 02 设计系统 ── */
    const r2 = canvas.maxY([c1, c2, c3, c4, n1, n2, n3], 72);
    canvas.addSection(r2, '02 设计系统');
    const dsY = r2 + 44;
    const sw = (hex, name) => '<div class="swatch-item"><div class="swatch-circle" style="background:' + hex + '"></div><div class="swatch-name">' + name + '</div><div class="swatch-hex">' + hex + '</div></div>';
    const colorCard = canvas.addDesignSystemCard(100, dsY, 600, null, 'color', { title: '色板（Forge v2.1 · 浅色产品界面）', html:
      '<div class="color-swatch-group" style="flex-wrap:wrap;gap:14px;">' +
      sw('#151A20', '墨 · 主按钮/文字') + sw('#F6F8FA', '画布底') + sw('#E6EAEF', '发丝线') + sw('#DBE0E6', '卡片轮廓') + sw('#C5CBD2', '描边') +
      sw('#255487', '钢蓝 · 信号') + sw('#186B45', '成功') + sw('#8A560C', '警示') + sw('#A82D2E', '危险') + sw('#185C7D', '信息') + sw('#0C1016', '代码底') + '</div>' });
    const typeCard = canvas.addDesignSystemCard(720, dsY, 460, null, 'typography', { title: '字阶（7 档 · 正文 14）', html:
      '<div class="type-sample-group">' +
      '<div class="type-sample-row"><span class="type-sample-meta">页面标题<br>26px / 600</span><span class="type-sample-text" style="font-size:26px;font-weight:600;">已上线接口</span></div>' +
      '<div class="type-sample-row"><span class="type-sample-meta">面板标题<br>20px / 600</span><span class="type-sample-text" style="font-size:20px;font-weight:600;">调用方需要传什么</span></div>' +
      '<div class="type-sample-row"><span class="type-sample-meta">正文<br>14px / 400</span><span class="type-sample-text" style="font-size:14px;">用一句话描述需求，平台带你走完上线流程。</span></div>' +
      '<div class="type-sample-row"><span class="type-sample-meta">辅助<br>12px / 400</span><span class="type-sample-text" style="font-size:12px;">发布会把当前已保存的配置生成为新版本</span></div>' +
      '<div class="type-sample-row"><span class="type-sample-meta">标签<br>11px / 500</span><span class="type-sample-text" style="font-size:11px;letter-spacing:.02em;">REQUEST METHOD · GET</span></div></div>' });
    const compCard = canvas.addDesignSystemCard(1200, dsY, 300, null, 'components', { title: '控件（墨色主按钮）', html:
      '<div style="display:flex;flex-direction:column;gap:10px;font-family:var(--font-sans);">' +
      '<button style="height:32px;padding:0 16px;border-radius:4px;border:none;background:#151A20;color:#FBFCFE;font-size:13px;font-weight:600;cursor:pointer;">生成草稿</button>' +
      '<button style="height:32px;padding:0 16px;border-radius:4px;border:1px solid #C5CBD2;background:#FFFFFF;color:#151A20;font-size:13px;cursor:pointer;">导出文档</button>' +
      '<div style="height:32px;padding:0 10px;border-radius:4px;border:1px solid #868D95;background:#FFFFFF;font-size:13px;color:#5D666F;display:flex;align-items:center;">搜索名称或路径</div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;"><span style="display:inline-flex;align-items:center;height:20px;padding:0 6px;border:1px solid #DBE0E6;border-radius:2px;font-size:12px;color:#434B54;background:#EFF2F6;">草稿</span>' +
      '<span style="display:inline-flex;align-items:center;height:20px;padding:0 6px;border:1px solid #C0E1CC;border-radius:2px;font-size:12px;color:#186B45;background:#E9F8EE;">已上线</span>' +
      '<span style="display:inline-flex;align-items:center;height:20px;padding:0 6px;border-radius:2px;font-size:11px;font-weight:600;letter-spacing:.02em;background:#EDF4FD;color:#386BA3;">GET</span>' +
      '<span style="display:inline-flex;align-items:center;height:20px;padding:0 6px;border:1px solid #EED2B5;border-radius:2px;font-size:12px;color:#8A560C;background:#FEF1E4;">待上线</span></div></div>' });
    const craftY = canvas.maxY([colorCard, typeCard, compCard], 18);
    const craft = canvas.addContextCard(100, craftY, 1400, null, 'Apple 工艺层（叠加在 Forge 之上，不换肤）', '<ul style="columns:2;column-gap:40px"><li>动效：按钮按压 scale(.97) 160ms；浮层入场 translateY(8px)+opacity 260ms；<code>prefers-reduced-motion</code> 时长 0.01ms</li><li>触控：28/32px 控件用透明伪元素把热区扩到 44×44；侧栏 1120 以下收 56px 图标轨</li><li>交互：Escape 只关最上层；外部 pointerdown 关闭；焦点环只在 :focus-visible；可逆操作用 Toast，不可逆才用模态确认</li><li>材质：毛玻璃仅用于 ⌘K / Toast；模态与抽屉保持实底 + 单层阴影；卡片仍零阴影</li></ul>');

    /* ── 03 设计稿 ── */
    const r3 = canvas.maxY([craft], 72);
    canvas.addSection(r3, '03 设计稿');
    canvas.addNote(100, r3 + 44, '排布说明', '按使用旅程排四段：做接口 → 取数 → 上线运行 → 平台设置与 Agent。每页都是 1440×900 原尺寸；点击页框右下「打开可交互版」进入活的原型。');
    let y = r3 + 44 + 72;
    const COLW = 1440 + 120, ROWH = 900 + 100;

    function group(name, items) {
      canvas.addSection(y, name);
      const gi = window.AF_BOARD.groups.length;
      window.AF_BOARD.groups.push({ name, pages: [] });
      const startY = y + 52;
      items.forEach((item, i) => {
        item.meta.group = name;
        item.meta.groupIndex = gi;
        const x = 100 + (i % 2) * COLW, yy = startY + Math.floor(i / 2) * ROWH;
        const m = mk(x, yy, item.meta, item.setup);
        window.AF_BOARD.groups[gi].pages.push(m);
      });
      y = startY + Math.ceil(items.length / 2) * ROWH - 10;
    }

    /* 03.1 做接口 */
    group('03.1 做接口', [
      { meta: { title: '工作台 · 默认', route: 'workbench', type: 'A', issues: ['导航收为「常用 5（含新建接口）+ 全部能力」折叠，路由不变', '去掉右侧重复的「需要你处理」：接下来要做 / 草稿 / 最近上线三区互不重复', '阶段与版本拆列；进度改为带标签的 5 段交付轨（草稿→已试运行→待上线→已上线→已交付）'] } },
      { meta: { title: '工作台 · 首次使用', route: 'workbench', type: 'A', issues: ['首次使用 4 步清单，数据就绪后自动收起', '顶部一句话入口 + 四类快捷 + 自然语言取数入口条（不再 3+2 孤行）'] }, setup: app => { app.st.firstRun = true; render(app); } },
      { meta: { title: '⌘K 全局搜索', route: 'workbench', type: '浮层', issues: ['补齐「问数据」「把接口交给 Agent」动作；页面 / 动作 / 接口三组'] }, setup: app => { AF.actions['palette-open'](app); app.st.palette.q = '订单'; AF.h.renderLayer(app); } },
      { meta: { title: '新建向导 · 选意图', route: 'new', type: 'A', needs: true, issues: ['四类卡片补「什么时候选它」判别句 + 拿不准对照', '右侧固定「将生成」产物预览卡', '标注「提案 · 需 AI 端点」：一句话生成草稿是 P2 新后端能力；当前可用示例 / 手动填写'] } },
      { meta: { title: '新建向导 · 确认字段', route: 'new', type: 'A', issues: ['文案统一为「下一步：试运行」「试运行」', '确认字段逐项可改，确认前不保存'] }, setup: app => { app.st.wizard = { kind: 'mock', step: 'confirm', sentence: '', draft: JSON.parse(JSON.stringify(AF.WIZ.mock)), trial: null, fresh: true, sample: {}, generating: false }; render(app); } },
      { meta: { title: '模拟数据 · 列表', route: 'mocks', type: 'B', issues: ['列表沿用旧结构，仅换 Forge 令牌与行反馈；阶段口径由工作台统一'] } },
      { meta: { title: '模拟数据 · 引导编辑', route: 'mock-guide', param: 'm1', type: 'A', issues: ['引导模式 4 节用业务语言；顶部保留引导/专家切换', '切换专家模式不改路由数据结构，草稿字段一一对应'] } },
      { meta: { title: '模拟数据 · 专家编辑', route: 'mock-expert', param: 'm1', type: 'B' } },
      { meta: { title: '模拟数据 · 场景响应', route: 'mock-expert', param: 'm1', type: 'B', issues: ['完整场景编辑留在专家模式；引导模式的「特殊情况」保留两条快捷'] }, setup: app => { app.st.tab['m1'] = 'scenes'; render(app); } },
      { meta: { title: '接入外部接口 · 专家设计', route: 'client-expert', param: 'c1', type: 'B' } },
      { meta: { title: '数据接口 · SQL 编辑器', route: 'dbapi-sql', param: 'd2', type: 'B' } },
      { meta: { title: '组合接口 · 引导', route: 'forward-guide', param: 'f1', type: 'A', issues: ['步骤卡用业务动词；「需要更复杂分支？打开高级编排」保留草稿'] } },
      { meta: { title: '组合接口 · 高级编排', route: 'forward-canvas', param: 'f1', type: 'B' } }
    ]);

    /* 03.2 取数 */
    group('03.2 取数', [
      { meta: { title: '自然语言取数 · 提问', route: 'nl2data', type: 'A', issues: ['空态不再是空白：右栏「这个数据源能回答什么」示例问题 + 指标 / 语义覆盖', '左栏保留示例问题、最近问过、新对话；提问区上提为生产性工作区'] } },
      { meta: { title: '自然语言取数 · 结果与变接口', route: 'nl2data', type: 'A', issues: ['右栏四 tab：取数结果 / SQL / 追问 / 已存模板', '补回代码已有能力：结论摘要、继续调整 chips、查看 SQL / Prompt、存查询模板', '主按钮唯一：把这次取数变成接口；单按钮进数据接口引导'] }, setup: app => { app.st.nl.question = '最近 7 天每天的成交额是多少？'; AF.actions['nl-send'](app, null, null, {}); } },
      { meta: { title: '语义配置', route: 'semantics', type: 'A', issues: ['开发者表格 → 三步引导：表说明 / 字段语义 / 业务黑话，字段改卡片式', '角色配白话解释；「计算口径」折叠进高级；底部「试问一句」即时回显理解结果', '顶部保留「返回数据库实例 / 自动生成语义」，底部单一主按钮保存'] } },
      { meta: { title: '数据库实例', route: 'instances', type: 'B' } },
      { meta: { title: '查询模板与指标', route: 'library', type: 'A', issues: ['新增口径摘要列与最近验证时间；tab 带计数', '行内只留「试运行」与「删除」，破坏性操作不紧邻主操作'] } }
    ]);

    /* 03.3 上线与运行 */
    group('03.3 上线与运行', [
      { meta: { title: '存为版本（弹窗）', route: 'mock-guide', param: 'm2', type: '浮层' }, setup: app => { app.st.items.find(i => i.id === 'm2').stage = 1; render(app); AF.actions['primary'](app, null, null, {}); } },
      { meta: { title: '上线确认（弹窗）', route: 'mock-guide', param: 'm2', type: '浮层', issues: ['发布说明必填并写明调用方能看到；上线后自动进入「交给调用方与 Agent」抽屉'] }, setup: app => { app.st.items.find(i => i.id === 'm2').stage = 2; render(app); AF.actions['primary'](app, null, null, {}); } },
      { meta: { title: '交给调用方（抽屉）', route: 'workbench', type: '浮层' }, setup: app => { AF.actions['share-open'](app, 'm1', null, {}); } },
      { meta: { title: '已上线接口', route: 'official', type: 'A', issues: ['去掉无表头开关：状态列 + 下架 / 重新上架 / 删除 三个独立动作，删除必须模态确认', '版本只显示一次；「可上架 vN」徽章单独成行不撑破；调用地址不折行', '行内新增「交给 Agent」：cURL / 环境变量 / 可复制指令，恢复来源筛选'] } },
      { meta: { title: '已上线接口详情 · 文档', route: 'official-detail', param: 'o1', type: 'B' } },
      { meta: { title: '已上线接口详情 · 配置与缓存', route: 'official-detail', param: 'o1', type: 'B' }, setup: app => { app.st.detailTab = 'cfg'; render(app); } },
      { meta: { title: '调用方与密钥', route: 'apps', type: 'A', issues: ['密钥默认掩码，点「查看一次」才显示明文；重置前写明旧密钥立即失效', '配额三个输入带单位（QPS / 每日 / 并发），行内操作只剩详情 / 移除', '项目启停与状态文字并列，不再只有无标签开关'] } },
      { meta: { title: '调用追踪', route: 'trace', type: 'A', issues: ['两张同形折线合并为一张 + 指标切换（调用量 / QPS 峰值）+ 数据表替代', '补 Y 轴刻度与时间点标签；链路追踪恢复「按时间 / 按接口」与钻取', 'AI 诊断由 stub 改为抽屉输出示例结论（正式版接 /ai-diagnose 端点）'] } },
      { meta: { title: '定时任务', route: 'tasks', type: 'B' } },
      { meta: { title: '自动化测试', route: 'tests', type: 'B' } }
    ]);

    /* 03.4 平台设置与 Agent */
    group('03.4 平台设置与 Agent', [
      { meta: { title: 'AI 模型', route: 'models', type: 'B' } },
      { meta: { title: 'Agent 接入', route: 'agent', type: 'A', issues: ['步骤状态由真实状态推导（下载 Skill → 签发令牌 → 验证连通），不再出现「无令牌却列出已签发令牌」', '资源 / 操作逐项配白话解释；未下载 Skill 不能创建令牌；已签发后步骤 2 折叠为摘要', '令牌明文仅本次显示并可「我已保存」隐藏；验证连通给出真实返回；令牌表补最近使用；操作记录可按令牌筛', '验证连通可先用 GET /api/agent/v1/mocks 组合；操作记录来自 audit_logs.agent_token_id'] } },
      { meta: { title: 'Webhook 通知', route: 'webhooks', type: 'B' } },
      { meta: { title: '审计日志', route: 'audit', type: 'B' } },
      { meta: { title: '平台问答（抽屉）', route: 'workbench', type: '浮层' }, setup: app => { AF.actions['help-open'](app); app.st.help = { turns: [{ role: 'q', text: '怎么把接口交给调用方？' }, { role: 'a', text: '在接口的引导页一路「下一步」：确认字段 → 试运行 → 存为版本 → 上线。上架后点「交给 Agent / 调用信息」，把 /open 调用地址和 api-key 发给调用方。' }], busy: false, q: '' }; AF.h.renderLayer(app); } }
    ]);

    /* 边界 & 缩略图布局数据 */
    window.AF_BOARD.bounds = { minX: 60, minY: 30, maxX: 100 + COLW + 1440 + 40, maxY: y + 60 };
  };
})();

/* 装配 + 懒挂载（进入视口前 500px 才 AF.mount，33 页不一次性渲染） */
(function () {
  window.AF_CANVAS_BUILD(window.canvas);
  const B = window.AF_BOARD, vp = document.getElementById('viewport');
  if (B && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => {
      entries.forEach(en => {
        if (!en.isIntersecting) return;
        const m = en.target.__meta;
        if (m) { m.ensure(); io.unobserve(en.target); }
      });
    }, { root: vp, rootMargin: '500px' });
    B.pages.forEach(m => { m.el.__meta = m; io.observe(m.el); });
  } else if (B) {
    B.pages.forEach(m => m.ensure());
  }
  vp.scrollTop = 0; vp.scrollLeft = 0; window.scrollTo(0, 0);
})();
