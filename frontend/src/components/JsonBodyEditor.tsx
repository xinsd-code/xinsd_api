'use client';

import FormSelect from '@/components/FormSelect';
import { useMemo, useRef, useState } from 'react';
import JsonEditor from './JsonEditor';
import { Icons } from './Icons';
import {
  JsonBodyField,
  JsonBodyFieldType,
  buildJsonBodyFromFields,
  detectJsonBodyFieldType,
  flattenJsonBody,
  parseJsonBody,
  stripPlaceholderSentinel,
} from '@/lib/json-body';

interface JsonBodyDraftField extends JsonBodyField {
  id: string;
}

interface JsonBodyEditorProps {
  value: string;
  onChange: (value: string) => void;
  mode?: 'design' | 'run';
  title?: string;
  emptyHint?: string;
  height?: number;
}

const FIELD_TYPES: JsonBodyFieldType[] = ['string', 'integer', 'number', 'boolean', 'object', 'array', 'null'];

function createEmptyField(): JsonBodyField {
  return {
    path: '',
    type: 'string',
    value: '',
  };
}

function toPersistedFields(fields: JsonBodyDraftField[]): JsonBodyField[] {
  return fields.map((field) => ({
    path: field.path,
    type: field.type,
    value: field.value,
  }));
}

export default function JsonBodyEditor({
  value,
  onChange,
  mode = 'design',
  title = 'JSON Body',
  emptyHint = '当前还没有可编辑的字段，可以直接在原始 JSON 中粘贴请求体，或手动新增字段。',
  height = 280,
}: JsonBodyEditorProps) {
  const [activeView, setActiveView] = useState<'form' | 'raw'>('form');
  const [lastSyncedValue, setLastSyncedValue] = useState(value);
  const [lastSerializedValue, setLastSerializedValue] = useState<string | null>(null);
  const [draftFields, setDraftFields] = useState<JsonBodyDraftField[]>(() => {
    const parsed = parseJsonBody(value);
    if (parsed.error || parsed.data === null) {
      return [];
    }
    return flattenJsonBody(parsed.data).map((field, index) => ({
      id: `json-body-field-${index}`,
      ...createEmptyField(),
      ...field,
    }));
  });
  const nextFieldIdRef = useRef(draftFields.length);

  const createDraftField = (field?: Partial<JsonBodyField>): JsonBodyDraftField => {
    const nextId = nextFieldIdRef.current;
    nextFieldIdRef.current += 1;
    return {
      id: `json-body-field-${nextId}`,
      ...createEmptyField(),
      ...field,
    };
  };

  const buildDraftFieldsFromValue = (rawValue: string): JsonBodyDraftField[] | null => {
    // 原样解析；含变量占位符时（#变量 / {{变量}} 使 JSON 暂时非法）先以哨兵字符串容忍解析，
    // 再把哨兵值还原为 #变量 展示，保证表单与原始 JSON 一致
    let parsed = parseJsonBody(rawValue);
    if ((parsed.error || parsed.data === null) && /(\{\{[^}]+\}\}|#[A-Za-z0-9_\u4e00-\u9fa5]+)/.test(rawValue)) {
      parsed = parseJsonBody(
        rawValue.replace(/(?:\{\{([^}]+)\}\}|#([A-Za-z0-9_\u4e00-\u9fa5]+))/g, (_, braced, hash) => `"\\u0000${braced ?? hash}\\u0000"`)
      );
    }
    if (parsed.error || parsed.data === null) {
      return null;
    }
    return flattenJsonBody(parsed.data).map((field, index) => {
      const base: JsonBodyDraftField = {
        id: `json-body-sync-${index}`,
        ...createEmptyField(),
        ...field,
      };
      const sentinel = typeof base.value === 'string' ? base.value.match(/^\u0000([\s\S]*)\u0000$/) : null;
      return sentinel ? { ...base, value: `#${sentinel[1]}` } : base;
    });
  };

  const parsedJson = useMemo(() => parseJsonBody(value), [value]);
  // 表单可编辑性判定复用占位符容忍解析：含 {{var}}/#变量 的体严格解析失败但属合法状态，不算待修复
  const draftParseFailed = useMemo(() => {
    if (!parsedJson.error) return false;
    return buildDraftFieldsFromValue(value) === null;
  }, [value, parsedJson.error]);

  if (value !== lastSyncedValue) {
    setLastSyncedValue(value);
    if (lastSerializedValue === value) {
      setLastSerializedValue(null);
    } else {
    const nextDraftFields = buildDraftFieldsFromValue(value);
    if (nextDraftFields) {
      setDraftFields(nextDraftFields);
    }
    }
  }

  const applyFields = (nextFields: JsonBodyDraftField[]) => {
    // 原始 JSON 待修复时 draftFields 是旧结构，禁止用旧字段整体回写覆盖用户正在编辑的原始 JSON
    if (draftParseFailed) return;
    setDraftFields(nextFields);
    nextFieldIdRef.current = Math.max(nextFieldIdRef.current, nextFields.length);
    try {
      // 变量占位符以原始类型输出（"id": {{TEST}}），解析变量后即为合法 JSON
      const nextBody = stripPlaceholderSentinel(JSON.stringify(buildJsonBodyFromFields(toPersistedFields(nextFields)), null, 2));
      setLastSerializedValue(nextBody);
      setLastSyncedValue(nextBody);
      onChange(nextBody);
    } catch {
      // 忽略字段构建中的临时无效输入，等待用户继续编辑
    }
  };

  const handleFieldChange = (index: number, patch: Partial<JsonBodyField>) => {
    const nextFields = draftFields.map((field, fieldIndex) =>
      fieldIndex === index ? { ...field, ...patch } : field
    );
    applyFields(nextFields);
  };

  const handleAddField = () => {
    applyFields([...draftFields, createDraftField()]);
  };

  const handleRemoveField = (index: number) => {
    const nextFields = draftFields.filter((_, fieldIndex) => fieldIndex !== index);
    applyFields(nextFields);
  };

  const fieldCountLabel = parsedJson.error ? '原始 JSON 待修复' : `${draftFields.length} 个字段`;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: height,
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-lg)',
        background: 'white',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          padding: '8px 12px',
          borderBottom: '1px solid var(--color-border)',
          background: 'var(--color-bg-subtle)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <strong style={{ fontSize: 13.5, letterSpacing: '-0.01em' }}>{title}</strong>
          <span
            style={{
              fontSize: 10.5,
              fontWeight: 800,
              color: parsedJson.error ? 'var(--color-danger)' : 'var(--color-success)',
              background: parsedJson.error ? 'var(--color-danger-soft)' : 'color-mix(in srgb, var(--color-success) 12%, white)',
              border: `1px solid ${parsedJson.error ? 'var(--color-danger)' : 'color-mix(in srgb, var(--color-success) 30%, var(--color-border))'}`,
              borderRadius: 999,
              padding: '2px 7px',
            }}
          >
            {fieldCountLabel}
          </span>
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'stretch', gap: 2, padding: 2, background: '#ffffff', border: '1px solid var(--color-border)', borderRadius: 999 }}>
          <button
            type="button"
            style={{
              padding: '4px 12px',
              borderRadius: 999,
              border: 'none',
              cursor: draftParseFailed ? 'not-allowed' : 'pointer',
              opacity: draftParseFailed ? 0.5 : 1,
              fontSize: 11.5,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              background: activeView === 'form' ? 'var(--color-primary)' : 'transparent',
              color: activeView === 'form' ? '#ffffff' : 'var(--color-text-secondary)',
              transition: 'all var(--transition-fast)',
            }}
            disabled={draftParseFailed}
            title={draftParseFailed ? '原始 JSON 存在语法错误，请先在原始 JSON 视图修复' : undefined}
            onClick={() => setActiveView('form')}
          >
            表单视图
          </button>
          <button
            type="button"
            style={{
              padding: '4px 12px',
              borderRadius: 999,
              border: 'none',
              cursor: 'pointer',
              fontSize: 11.5,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              background: activeView === 'raw' ? 'var(--color-primary)' : 'transparent',
              color: activeView === 'raw' ? '#ffffff' : 'var(--color-text-secondary)',
              transition: 'all var(--transition-fast)',
            }}
            onClick={() => setActiveView('raw')}
          >
            原始 JSON
          </button>
        </div>
      </div>

      {activeView === 'form' && draftParseFailed ? (
        <div
          style={{
            border: '1px dashed var(--color-danger)',
            borderRadius: 'var(--radius-lg)',
            background: 'var(--color-danger-soft)',
            margin: 16,
            padding: '28px 20px',
            textAlign: 'center',
            color: 'var(--color-danger)',
            fontSize: 13,
            lineHeight: 1.7,
          }}
        >
          原始 JSON 存在语法错误，字段编辑已暂停：请切换到「原始 JSON」修复后再编辑，避免用旧字段覆盖你的修改。
        </div>
      ) : activeView === 'form' ? (
        <div
          style={{
            // 容器偏窄时四列表格横向滚动（各行为独立 grid，min-content 保证表头与行对齐）
            overflowX: 'auto',
          }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(160px, 1.2fr) 120px minmax(180px, 1fr) 44px',
              gap: 10,
              padding: '10px 16px',
              borderBottom: '1px solid var(--color-border)',
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              color: 'var(--color-text-muted)',
              minWidth: 'min-content',
            }}
          >
            <span>字段路径</span>
            <span>类型</span>
            <span>{mode === 'run' ? '当前值' : '默认值 / 匹配值'}</span>
            <span />
          </div>

          <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {draftFields.length === 0 ? (
              <div
                style={{
                  border: '1px dashed var(--color-border)',
                  borderRadius: 'var(--radius-lg)',
                  background: 'var(--color-bg-subtle)',
                  padding: '28px 20px',
                  textAlign: 'center',
                  color: 'var(--color-text-muted)',
                  fontSize: 13,
                  lineHeight: 1.7,
                }}
              >
                {emptyHint}
              </div>
            ) : (
              draftFields.map((field, index) => {
                const isStructuredValue = field.type === 'object' || field.type === 'array';
                return (
                  <div
                    key={field.id}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(160px, 1.2fr) 120px minmax(180px, 1fr) 44px',
                      gap: 10,
                      alignItems: 'start',
                      minWidth: 'min-content',
                    }}
                  >
                    <input
                      className="form-input"
                      name={`json-body-path-${mode}-${index}`}
                      aria-label={`JSON 字段路径 ${index + 1}`}
                      value={field.path}
                      placeholder="如 user.id / items[0].sku"
                      style={{ fontFamily: 'var(--font-mono)', fontSize: 13, minHeight: 38 }}
                      onChange={(event) => handleFieldChange(index, { path: event.target.value })}
                    />
                    <FormSelect
                      className="form-select"
                      name={`json-body-type-${mode}-${index}`}
                      aria-label={`JSON 字段类型 ${index + 1}`}
                      value={field.type}
                      style={{ height: 38, fontSize: 12, fontWeight: 700 }}
                      onChange={(event) => {
                        const nextType = event.target.value as JsonBodyFieldType;
                        let nextValue = field.value;
                        if (nextType === 'object' && detectJsonBodyFieldType(field.value) !== 'object') nextValue = '{}';
                        if (nextType === 'array' && detectJsonBodyFieldType(field.value) !== 'array') nextValue = '[]';
                        if (nextType === 'null') nextValue = '';
                        handleFieldChange(index, { type: nextType, value: nextValue });
                      }}
                    >
                      {FIELD_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {type}
                        </option>
                      ))}
                    </FormSelect>
                    {isStructuredValue ? (
                      <textarea
                        className="form-input"
                        name={`json-body-value-${mode}-${index}`}
                        aria-label={`JSON 字段值 ${index + 1}`}
                        value={field.value}
                        placeholder={field.type === 'object' ? '{\n  "nested": true\n}' : '[\n  "item-1"\n]'}
                        style={{
                          minHeight: 92,
                          resize: 'vertical',
                          fontFamily: 'var(--font-mono)',
                          fontSize: 13,
                          lineHeight: 1.6,
                          paddingTop: 10,
                        }}
                        onChange={(event) => handleFieldChange(index, { value: event.target.value })}
                      />
                    ) : (
                      <input
                        className="form-input"
                        name={`json-body-value-${mode}-${index}`}
                        aria-label={`JSON 字段值 ${index + 1}`}
                        value={field.value}
                        placeholder={field.type === 'boolean' ? 'true / false' : '请输入字段值'}
                        style={{ fontFamily: 'var(--font-mono)', fontSize: 13, minHeight: 38 }}
                        onChange={(event) => handleFieldChange(index, { value: event.target.value })}
                      />
                    )}
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon btn-sm"
                      style={{ color: 'var(--color-danger)', marginTop: 2 }}
                      onClick={() => handleRemoveField(index)}
                      title="删除字段"
                    >
                      <Icons.Trash size={14} />
                    </button>
                  </div>
                );
              })
            )}

            <button
              type="button"
              className="btn btn-secondary"
              style={{ alignSelf: 'flex-start' }}
              onClick={handleAddField}
            >
              <Icons.Plus size={14} />
              新增字段
            </button>
          </div>
        </div>
      ) : (
        <JsonEditor
          value={value}
          onChange={onChange}
          height={height}
          textareaName={`json-body-editor-${mode}`}
          textareaLabel={`${title} 原始 JSON`}
          bare
        />
      )}
    </div>
  );
}
