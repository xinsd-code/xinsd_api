'use client';

import { useRef, useEffect } from 'react';
import { Icons } from './Icons';

interface JsonEditorProps {
  value: string;
  onChange: (value: string) => void;
  height?: number;
  textareaName?: string;
  textareaLabel?: string;
  /** 非 JSON 内容（如 SSE 流式响应）隐藏格式校验条与格式化/压缩按钮 */
  hideToolbar?: boolean;
  /** 无边框模式：去掉 card 描边与背景，文本域填满父容器（响应面板平铺展示用） */
  bare?: boolean;
}

export default function JsonEditor({
  value,
  onChange,
  height = 200,
  textareaName = 'json-editor',
  textareaLabel = 'JSON 编辑器',
  hideToolbar = false,
  bare = false,
}: JsonEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (textareaRef.current && !bare) {
      textareaRef.current.style.height = `${height}px`;
    }
  }, [bare, height]);

  const handleFormat = () => {
    try {
      const parsed = JSON.parse(value);
      onChange(JSON.stringify(parsed, null, 2));
    } catch {
      // 格式不正确，跳过格式化
    }
  };

  const handleMinify = () => {
    try {
      const parsed = JSON.parse(value);
      onChange(JSON.stringify(parsed));
    } catch {
      // 格式不正确，跳过压缩
    }
  };

  const isValidJson = (() => {
    try {
      JSON.parse(value);
      return true;
    } catch {
      return false;
    }
  })();

  return (
    <div
      className={bare ? undefined : 'card'}
      style={bare
        ? { flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, background: 'white' }
        : { border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)', overflow: 'hidden', background: 'white' }}
    >
      {!hideToolbar && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 16px', background: 'var(--color-bg-subtle)', borderBottom: '1px solid var(--color-border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {isValidJson ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--color-success)', fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>
                <Icons.Check size={12} />
                JSON 格式正确
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--color-danger)', fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>
                <Icons.Info size={12} />
                JSON 格式有误
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 4 }}>
            <button type="button" className="btn btn-ghost btn-sm" style={{ height: 24, fontSize: 11, fontWeight: 700, padding: '0 8px' }} onClick={handleFormat}>格式化</button>
            <button type="button" className="btn btn-ghost btn-sm" style={{ height: 24, fontSize: 11, fontWeight: 700, padding: '0 8px' }} onClick={handleMinify}>压缩</button>
          </div>
        </div>
      )}
      <div style={{ padding: 0, display: 'flex', flexDirection: 'column', flex: bare ? 1 : undefined, minHeight: bare ? 0 : undefined }}>
        <textarea
          ref={textareaRef}
          name={textareaName}
          aria-label={textareaLabel}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          style={{
            width: '100%',
            minHeight: bare ? 0 : height,
            flex: bare ? 1 : undefined,
            height: bare ? 'auto' : undefined,
            resize: bare ? 'none' : 'vertical',
            padding: 16,
            border: 'none',
            outline: 'none',
            fontFamily: 'var(--font-mono)',
            fontSize: 13,
            lineHeight: 1.6,
            color: 'var(--color-text)',
            background: 'transparent',
            tabSize: 2,
            display: 'block'
          }}
          spellCheck={false}
          placeholder='{ "data": "在此处输入 JSON" }'
        />
      </div>
    </div>
  );
}
