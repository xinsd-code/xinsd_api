'use client';

import { MockScenario } from '@/lib/types';
import JsonEditor from './JsonEditor';
import KeyValueEditor from './KeyValueEditor';
import { Icons } from './Icons';
import styles from './scenario-list-editor.module.css';

interface ScenarioListEditorProps {
  scenarios: MockScenario[];
  onChange: (scenarios: MockScenario[]) => void;
}

const emptyScenario = (): MockScenario => ({
  name: '',
  priority: 0,
  match: { headers: [], params: [], bodyContains: '' },
  status: null,
  body: JSON.stringify({ message: 'scenario hit' }, null, 2),
});

/** 场景规则编辑器（N1）：每条场景 = 匹配条件（请求头/参数/请求体包含）+ 响应状态码与响应体。
 *  匹配条件以行数组为编辑态（空 key 行合法），转 map 在保存载荷 collectPayload 完成。 */
export default function ScenarioListEditor({ scenarios, onChange }: ScenarioListEditorProps) {
  const update = (index: number, patch: Partial<MockScenario>) => {
    onChange(scenarios.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  return (
    <div className={styles.list}>
      {scenarios.map((scenario, index) => (
        <div key={index} className={styles.card}>
          <div className={styles.cardHead}>
            <input
              className="form-input"
              style={{ height: 32, fontWeight: 700, maxWidth: 220 }}
              placeholder="场景名称，例如：用户不存在"
              value={scenario.name}
              onChange={(event) => update(index, { name: event.target.value })}
            />
            <span className={styles.hint}>按优先级升序首个命中生效</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onChange(scenarios.filter((_, i) => i !== index))}
              title="删除该场景"
            >
              <Icons.Trash size={13} />
              删除
            </button>
          </div>

          <div className={styles.grid}>
            <div className={styles.field}>
              <label className={styles.label}>优先级</label>
              <input
                type="number"
                className="form-input"
                min={0}
                value={scenario.priority}
                onChange={(event) => update(index, { priority: parseInt(event.target.value) || 0 })}
              />
            </div>
            <div className={styles.field}>
              <label className={styles.label}>响应状态码（留空用默认）</label>
              <input
                type="number"
                className="form-input"
                placeholder="200"
                value={scenario.status ?? ''}
                onChange={(event) => update(index, { status: event.target.value === '' ? null : parseInt(event.target.value) || null })}
              />
            </div>
          </div>

          <div className={styles.matchGrid}>
            <div className={styles.field}>
              <label className={styles.label}>请求头匹配</label>
              <KeyValueEditor
                items={scenario.match.headers}
                onChange={(rows) => update(index, { match: { ...scenario.match, headers: rows } })}
                keyPlaceholder="Header Key"
                valuePlaceholder="期望的值"
                addLabel="添加请求头条件"
              />
            </div>
            <div className={styles.field}>
              <label className={styles.label}>参数匹配（Query / Body）</label>
              <KeyValueEditor
                items={scenario.match.params}
                onChange={(rows) => update(index, { match: { ...scenario.match, params: rows } })}
                keyPlaceholder="参数名"
                valuePlaceholder="期望的值"
                addLabel="添加参数条件"
              />
            </div>
          </div>

          <div className={styles.field}>
            <label className={styles.label}>请求体包含（子串匹配）</label>
            <input
              className="form-input"
              placeholder="例如：&quot;status&quot;:&quot;deleted&quot;"
              value={scenario.match.bodyContains}
              onChange={(event) => update(index, { match: { ...scenario.match, bodyContains: event.target.value } })}
            />
          </div>

          <div className={styles.field}>
            <label className={styles.label}>场景响应体</label>
            <div className={styles.editorBox}>
              <JsonEditor value={scenario.body} onChange={(next) => update(index, { body: next })} height={160} />
            </div>
          </div>
        </div>
      ))}

      <button
        type="button"
        className="btn btn-secondary btn-sm"
        onClick={() => onChange([...scenarios, emptyScenario()])}
        disabled={scenarios.length >= 50}
      >
        <Icons.Plus size={13} />
        添加场景
      </button>
      {scenarios.length >= 50 && <span className={styles.hint}>最多 50 个场景</span>}
    </div>
  );
}
