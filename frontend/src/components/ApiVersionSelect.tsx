'use client';

import { useEffect, useState } from 'react';
import FormSelect from './FormSelect';
import type { ModuleVersion } from '@/lib/types';

/** 版本所属模块：对应后端版本端点 /api/<base>/{id}/versions */
export type VersionedModule = 'api-client' | 'db-apis' | 'forwards';

interface ApiVersionSelectProps {
  module: VersionedModule;
  apiId: string;
  value: number | null | undefined;
  onChange: (version: number | null) => void;
}

/** 引用处的接口版本选择器：默认「最新版本」（跟随最新已发布版本），可固定具体版本号 */
export default function ApiVersionSelect({ module, apiId, value, onChange }: ApiVersionSelectProps) {
  const requestKey = `${module}/${apiId}`;
  const [result, setResult] = useState<{ key: string; versions: ModuleVersion[] } | null>(null);
  const loaded = !apiId || result?.key === requestKey;
  const versions = apiId && result?.key === requestKey ? result.versions : [];

  useEffect(() => {
    let cancelled = false;
    if (!apiId) return;
    fetch(`/api/${module}/${apiId}/versions`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data: ModuleVersion[]) => {
        if (!cancelled) {
          setResult({ key: requestKey, versions: Array.isArray(data) ? data : [] });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setResult({ key: requestKey, versions: [] });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [module, apiId, requestKey]);

  return (
    <FormSelect
      className="form-select"
      value={value == null ? '' : String(value)}
      onChange={(event) => onChange(event.target.value === '' ? null : Number(event.target.value))}
    >
      <option value="">
        {loaded && versions.length === 0 ? '最新版本（未发布版本，按实时配置）' : '最新版本'}
      </option>
      {versions.map((item) => (
        <option key={item.id} value={String(item.version)}>
          v{item.version}
          {item.comment ? ` · ${item.comment}` : ''}
          {item.latest ? ' · 最新' : ''}
        </option>
      ))}
    </FormSelect>
  );
}
