import type { OrchestrationConfig } from './types';

// 问答只读取节点配置中可修改的转换字段。
function transformFields(graph: OrchestrationConfig, edits: Record<string, string> = {}) {
  const fields: Record<string, string> = {};
  for (const node of graph.nodes) {
    const config = node.config as unknown as Record<string, unknown>;
    const prefix = `${node.id}/${node.type}/`;
    function text(parent: Record<string, unknown>, name: string, path = '', options?: string[]) {
      const key = prefix + path + name;
      fields[key] = String(parent[name] ?? '');
      if (Object.hasOwn(edits, key)) {
        const value = edits[key];
        if (typeof value !== 'string' || value.length > 4000 || (options && !options.includes(value))) {
          throw new Error('建议包含无效的字段值：' + key);
        }
        parent[name] = value;
      }
    }
    if (node.type === 'sort') {
      text(config, 'arrayPath');
      text(config, 'sortField');
      text(config, 'order', '', ['asc', 'desc']);
      const key = prefix + 'limit';
      fields[key] = String(config.limit ?? '');
      if (Object.hasOwn(edits, key)) {
        const limit = Number(edits[key]);
        if (edits[key] === '') delete config.limit;
        else if (Number.isSafeInteger(limit) && limit > 0) config.limit = limit;
        else throw new Error('排序条数必须为正整数');
      }
    } else if (node.type === 'filter' || node.type === 'output') {
      const filter = node.type === 'filter';
      text(config, 'mode', '', filter ? ['include', 'exclude'] : ['merge', 'replace']);
      const key = prefix + 'fields';
      fields[key] = JSON.stringify(config.fields ?? (filter ? [] : {}));
      if (Object.hasOwn(edits, key)) {
        const parsed: unknown = JSON.parse(edits[key]);
        if (filter) {
          if (!Array.isArray(parsed) || !parsed.every(v => typeof v === 'string' && v.trim())) {
            throw new Error('筛选字段需要是字段名数组');
          }
        } else if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)
            || !Object.entries(parsed).every(([name, ref]) => name.trim() && typeof ref === 'string' && ref.trim())) {
          throw new Error('结果组装需要提供输出字段名和对应的来源路径');
        }
        config.fields = parsed;
      }
    } else if (node.type === 'map' || node.type === 'compute') {
      const mapping = node.type === 'map';
      const list = mapping ? 'mappings' : 'computations';
      const names = mapping ? ['from', 'to'] : ['field', 'expression', 'sourceField'];
      const items = config[list];
      if (Array.isArray(items)) items.forEach((row, index) => {
        if (row && typeof row === 'object') names.forEach(name => text(row, name, list + '/' + index + '/'));
      });
    } else if (node.type === 'join') {
      for (const key of ['left', 'right', 'leftKey', 'rightKey', 'as']) text(config, key);
    } else if (node.type === 'fetch') {
      text(config, 'outputKey');
    }
  }
  if (Object.keys(edits).some(key => !Object.hasOwn(fields, key))) throw new Error('节点或字段已变化，请重新生成建议');
  return fields;
}

export function orchestrationFields(graph: OrchestrationConfig) { return transformFields(graph); }

export function applyOrchestrationEdits(graph: OrchestrationConfig, edits: Record<string, string>) {
  const draft = structuredClone(graph);
  transformFields(draft, edits);
  return draft;
}
