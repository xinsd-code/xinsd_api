'use client';

import { StreamConfig } from '@/lib/types';
import { Icons } from '@/components/Icons';
import styles from './stream-config-editor.module.css';

interface StreamConfigEditorProps {
  config: StreamConfig;
  onChange: (config: StreamConfig) => void;
}

export default function StreamConfigEditor({
  config,
  onChange,
}: StreamConfigEditorProps) {
  const handleChunkChange = (index: number, value: string) => {
    const newChunks = config.chunks.map((chunk, i) =>
      i === index ? value : chunk
    );
    onChange({ ...config, chunks: newChunks });
  };

  const handleAddChunk = () => {
    onChange({ ...config, chunks: [...config.chunks, ''] });
  };

  const handleRemoveChunk = (index: number) => {
    const newChunks = config.chunks.filter((_, i) => i !== index);
    onChange({ ...config, chunks: newChunks });
  };

  return (
    <div>
      <div className="form-group">
        <label className="form-label">Chunk 间隔时间 (ms)</label>
        <input
          type="number"
          className="form-input"
          value={config.chunkDelay}
          onChange={(e) => {
            // 区分"清空输入"(NaN→0) 与合法的 0，避免 parseInt||100 把 0 吞成 100
            const parsed = parseInt(e.target.value, 10);
            onChange({ ...config, chunkDelay: Number.isNaN(parsed) ? 0 : parsed });
          }}
          min={0}
          style={{ maxWidth: 200 }}
        />
      </div>

      <div className="form-group">
        <label className="form-label">
          数据块列表
          <span className={styles.count}>{config.chunks.length} 块</span>
        </label>
        <div className={styles.chunkList}>
          {config.chunks.map((chunk, index) => (
            <div key={index} className={styles.chunkCard}>
              <span className={styles.chunkIndex}>{index + 1}</span>
              <textarea
                className={styles.chunkInput}
                value={chunk}
                onChange={(e) => handleChunkChange(index, e.target.value)}
                placeholder={`第 ${index + 1} 个数据块（JSON 或纯文本）`}
                rows={2}
              />
              <button
                type="button"
                className={styles.chunkRemove}
                onClick={() => handleRemoveChunk(index)}
                title="删除该数据块"
              >
                <Icons.X size={14} />
              </button>
            </div>
          ))}
        </div>
        <button type="button" className={styles.addBtn} onClick={handleAddChunk}>
          <Icons.Plus size={14} />
          添加数据块
        </button>
      </div>
    </div>
  );
}
