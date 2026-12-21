
(function () {
  /* 画布装配：与可交互原型同一份界面源（AF.*），逐页 1440×900 静态渲染 */
  window.AF_CANVAS_BUILD = function (canvas) {
    const AF = window.AF, H = AF.h;
    const render = app => H.renderApp(app);
    function mk(x, y, label, route, param, setup) {
      const el = canvas.addPage(x, y, 1440, 900, label, '<div style="width:100%;height:100%"></div>');
      const host = el.querySelector('.page-content > div');
      const app = AF.mount(host, { live: false, static: true, route, param: param || null });
      if (setup) setup(app);
      return el;
    }

    /* ── 01 项目介绍 ── */
    canvas.addSection(40, '01 项目介绍');
    const t1 = canvas.addTitle(100, 90, 'API Forge 改版 · 全量 UI 稿', { fontSize: 52, fontWeight: 700 });
    const d1 = canvas.addText(100, canvas.below(t1, 12), '面向产品经理与 Agent 的接口平台改版设计稿。\n引导模式与专家模式并存，路由与现有功能一一对应。\n与「APIForge-可交互原型.html」同一份界面源，内容一致。', { fontSize: 15, maxWidth: 520 });
    const tgY = canvas.below(d1, 16);
    const g1 = canvas.addTag(100, tgY, '双轨模式');
    const g2 = canvas.addTag(canvas.rightOf(g1, 8), tgY, 'Forge v2.1 视觉');
    const g3 = canvas.addTag(canvas.rightOf(g2, 8), tgY, '示例数据');
    const g4 = canvas.addTag(canvas.rightOf(g3, 8), tgY, '可点击原型');
    const cdY = canvas.below(g1, 24);
    const c1 = canvas.addContextCard(100, cdY, 320, null, '改了什么', '<ul><li>新增引导模式，专家编辑器原样保留</li><li>导航重组为五组，路由不变</li><li>PM 自己能走完 上线 → 交给调用方</li><li>Agent 一等公民：Skill、令牌、操作记录</li></ul>');
    const c2 = canvas.addContextCard(440, cdY, 320, null, '怎么确认', '<ul><li>按 01 → 02 → 03 的顺序看</li><li>每个界面都是 1440×900 原尺寸</li><li>弹窗与抽屉单独成页呈现</li><li>交互细节请打开可交互原型对照</li></ul>');
    const c3 = canvas.addContextCard(780, cdY, 300, null, '覆盖范围', '<ul><li>A 类重设计 10 组界面</li><li>B 类换壳 12 组界面</li><li>通用弹窗与抽屉 9 个</li><li>审计 must-fix 0（1440 / 1280 / 1024）</li></ul>');
    const ntY = canvas.maxY([c1, c2, c3], 28);
    const n1 = canvas.addNote(100, ntY, '视觉基线', '颜色是信号不是装饰：墨色主按钮、钢蓝只做选中与链接、卡片无阴影、代码面恒为深底。');
    canvas.addNote(canvas.rightOf(n1, 20), ntY, '如实说明', '界面内全部为示例数据；「选客户端拿配置」简化为「选配置格式」，「验证连通」是需要新增的后端能力，画布备注里已标注。');

    /* ── 02 设计系统 ── */
    const r2 = canvas.maxY([c1, c2, c3, n1], 80);
    canvas.addSection(r2, '02 设计系统');
    const dsY = r2 + 200;
    const sw = (hex, name) => '<div class="swatch-item"><div class="swatch-circle" style="background:' + hex + '"></div><div class="swatch-name">' + name + '</div><div class="swatch-hex">' + hex + '</div></div>';
    const colorCard = canvas.addDesignSystemCard(100, dsY, 620, null, 'color', { title: '色板（Forge v2.1）', html:
      '<div class="color-swatch-group" style="flex-wrap:wrap;gap:14px;">' +
      sw('#151A20', '墨 · 主按钮/文字') + sw('#F6F8FA', '画布底') + sw('#E6EAEF', '发丝线') + sw('#DBE0E6', '卡片轮廓') + sw('#C5CBD2', '描边') +
      sw('#255487', '钢蓝 · 信号') + sw('#186B45', '成功') + sw('#8A560C', '警示') + sw('#A82D2E', '危险') + sw('#185C7D', '信息') + sw('#0C1016', '代码底') + '</div>' });
    const typeCard = canvas.addDesignSystemCard(740, dsY, 470, null, 'typography', { title: '字阶（7 档）', html:
      '<div class="type-sample-group">' +
      '<div class="type-sample-row"><span class="type-sample-meta">页面标题<br>26px / 600</span><span class="type-sample-text" style="font-size:26px;font-weight:600;">已上线接口</span></div>' +
      '<div class="type-sample-row"><span class="type-sample-meta">面板标题<br>20px / 600</span><span class="type-sample-text" style="font-size:20px;font-weight:600;">调用方需要传什么</span></div>' +
      '<div class="type-sample-row"><span class="type-sample-meta">正文<br>14px / 400</span><span class="type-sample-text" style="font-size:14px;">用一句话描述需求，平台带你走完上线流程。</span></div>' +
      '<div class="type-sample-row"><span class="type-sample-meta">辅助<br>12px / 400</span><span class="type-sample-text" style="font-size:12px;">发布会把当前已保存的配置生成为新版本</span></div>' +
      '<div class="type-sample-row"><span class="type-sample-meta">标签<br>11px / 500</span><span class="type-sample-text" style="font-size:11px;letter-spacing:.02em;">REQUEST METHOD · GET</span></div></div>' });
    const compCard = canvas.addDesignSystemCard(1230, dsY, 300, null, 'components', { title: '控件', html:
      '<div style="display:flex;flex-direction:column;gap:10px;font-family:var(--font-sans,system-ui);">' +
      '<button style="height:32px;padding:0 16px;border-radius:4px;border:none;background:#151A20;color:#FBFCFE;font-size:13px;font-weight:600;cursor:pointer;">生成接口</button>' +
      '<button style="height:32px;padding:0 16px;border-radius:4px;border:1px solid #C5CBD2;background:#FFFFFF;color:#151A20;font-size:13px;cursor:pointer;">导出文档</button>' +
      '<div style="height:32px;padding:0 10px;border-radius:4px;border:1px solid #868D95;background:#FFFFFF;font-size:13px;color:#5D666F;display:flex;align-items:center;">搜索名称或路径</div>' +
      '<div style="display:flex;gap:6px;"><span style="display:inline-flex;align-items:center;height:20px;padding:0 6px;border:1px solid #DBE0E6;border-radius:2px;font-size:12px;color:#434B54;background:#EFF2F6;">草稿</span>' +
      '<span style="display:inline-flex;align-items:center;height:20px;padding:0 6px;border:1px solid #C0E1CC;border-radius:2px;font-size:12px;color:#186B45;background:#E9F8EE;">已上线</span>' +
      '<span style="display:inline-flex;align-items:center;height:20px;padding:0 6px;border-radius:2px;font-size:11px;font-weight:600;letter-spacing:.02em;background:#EDF4FD;color:#386BA3;">GET</span></div></div>' });

    /* ── 03 设计稿 ── */
    const r3 = canvas.maxY([colorCard, typeCard, compCard], 80);
    canvas.addSection(r3, '03 设计稿');
    canvas.addNote(100, r3 + 52, '排布说明', '按使用旅程排布：做接口 → 取数 → 上线运行 → 平台设置。弹窗与抽屉单独成页。');
    let x = 100, y = r3 + 120, n = 0;
    const COL = 2, XW = 1440 + 120, YH = 900 + 100;
    function put(label, route, param, setup) {
      mk(x + (n % COL) * XW, y + Math.floor(n / COL) * YH, label, route, param, setup);
      n++;
    }
    put('工作台 · 默认', 'workbench');
    put('工作台 · 首次使用', 'workbench', null, app => { app.st.firstRun = true; render(app); });
    put('⌘K 全局搜索', 'workbench', null, app => { AF.actions['palette-open'](app); app.st.palette.q = '订单'; AF.h.renderLayer(app); });
    put('新建向导 · 选意图', 'new');
    put('新建向导 · 确认字段', 'new', null, app => { app.st.wizard = { kind: 'mock', step: 'confirm', sentence: '', draft: JSON.parse(JSON.stringify(AF.WIZ.mock)), trial: null, fresh: true, sample: {}, generating: false }; render(app); });
    put('模拟数据 · 列表', 'mocks');
    put('模拟数据 · 引导编辑', 'mock-guide', 'm1');
    put('模拟数据 · 专家编辑', 'mock-expert', 'm1');
    put('模拟数据 · 场景响应', 'mock-expert', 'm1', app => { app.st.tab['m1'] = 'scenes'; render(app); });
    put('接入外部接口 · 专家设计', 'client-expert', 'c1');
    put('数据接口 · SQL 编辑器', 'dbapi-sql', 'd2');
    put('组合接口 · 引导', 'forward-guide', 'f1');
    put('组合接口 · 高级编排', 'forward-canvas', 'f1');
    put('自然语言取数 · 提问', 'nl2data');
    put('自然语言取数 · 结果与变接口', 'nl2data', null, app => { app.st.nl.question = '最近 7 天每天的成交额是多少？'; AF.actions['nl-send'](app, null, null, {}); });
    put('存为版本（弹窗）', 'mock-guide', 'm2', app => { app.st.items.find(i => i.id === 'm2').stage = 1; render(app); AF.actions['primary'](app, null, null, {}); });
    put('上线确认（弹窗）', 'mock-guide', 'm2', app => { app.st.items.find(i => i.id === 'm2').stage = 2; render(app); AF.actions['primary'](app, null, null, {}); });
    put('交给调用方（抽屉）', 'workbench', null, app => AF.actions['share-open'](app, 'm1', null, {}));
    put('已上线接口', 'official');
    put('正式接口详情 · 文档', 'official-detail', 'o1');
    put('正式接口详情 · 配置与缓存', 'official-detail', 'o1', app => { app.st.detailTab = 'cfg'; render(app); });
    put('调用方与密钥', 'apps');
    put('调用追踪', 'trace');
    put('定时任务', 'tasks');
    put('自动化测试', 'tests');
    put('数据库实例', 'instances');
    put('语义配置', 'semantics');
    put('查询模板与指标', 'library');
    put('AI 模型', 'models');
    put('Agent 接入', 'agent');
    put('Webhook 通知', 'webhooks');
    put('审计日志', 'audit');
    put('平台问答（抽屉）', 'workbench', null, app => { AF.actions['help-open'](app); app.st.help = { turns: [{ role: 'q', text: '怎么把接口交给调用方？' }, { role: 'a', text: '在接口的引导页一路「下一步」：确认字段 → 试运行 → 存为版本 → 上线。上架后把 /open 调用地址和 api-forge-key 密钥发给调用方。' }], busy: false, q: '' }; AF.h.renderLayer(app); });
  };
  window.AF_CANVAS_BUILD(window.canvas);
  /* 带输入框的浮层页 focus() 会滚动画布视口，装配完必须回到原点 */
  const vp = document.getElementById('viewport');
  vp.scrollTop = 0; vp.scrollLeft = 0;
  window.scrollTo(0, 0);
})();
