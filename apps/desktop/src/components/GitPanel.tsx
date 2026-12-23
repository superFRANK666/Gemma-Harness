import { ChevronRight, FileDiff, RefreshCw, WrapText } from 'lucide-react';
import { useMemo, useState } from 'react';
import { parseGitDiffResult } from '../utils/sessionEvents';
import { IconButton } from './Mark';
import type { Inspector } from '../utils/useInspector';
export default function GitPanel({ inspector }: { inspector: Inspector }) {
  const { workspace, diff, loadDiff } = inspector;
  const [wrap, setWrap] = useState(false);
  const { busy: inspecting, data, error } = diff;
  const parsedDiff = useMemo(() => (data ? parseGitDiffResult(data) : null), [data]);
  return (
    <>
      <div className="inspector-heading">
        <span>未暂存变更</span>
        {!!parsedDiff?.files.length && (
          <button type="button" className={'icon-button' + (wrap ? ' active' : '')}
            aria-label="差异自动换行" title="差异自动换行" aria-pressed={wrap} onClick={() => setWrap(value => !value)}>
            <WrapText size={15} />
          </button>
        )}
        <IconButton label="刷新 Git 变更" disabled={inspecting || !workspace} onClick={() => void loadDiff()}>
          <RefreshCw size={14} className={inspecting ? 'spin' : ''} />
        </IconButton>
      </div>
      {error && (
        <p role="alert" className="tool-error">
          {error}
        </p>
      )}
      {parsedDiff ? (
        parsedDiff.files.length > 0 ? (
          <div className="diff-viewer">
            <div className="diff-summary">
              <span>{parsedDiff.files.length} 个文件变更</span>
              <span className="diff-stats">
                <em className="add">+{parsedDiff.additions}</em>
                <em className="del">-{parsedDiff.deletions}</em>
              </span>
            </div>
            {(parsedDiff.truncated || parsedDiff.error) && (
              <div className="diff-notice" role="status">
                {parsedDiff.error && <p>{parsedDiff.error}</p>}
                {parsedDiff.truncated && (
                  <p>
                    差异预览已截断
                    {parsedDiff.artifact ? ` · 完整输出：${parsedDiff.artifact}` : ''}
                  </p>
                )}
              </div>
            )}
            {parsedDiff.files.map((item, idx) => (
              <details open className="diff-file" key={`${item.path}-${idx}`}>
                <summary className="diff-file-header" title={item.path}>
                  <ChevronRight size={14} aria-hidden="true" />
                  <span>{item.path}</span>
                  <small>
                    +{item.additions} -{item.deletions}
                  </small>
                </summary>
                <button className="diff-jump" onClick={() => {
                  const hunk = item.lines.find(line => line.text.startsWith('@@'))?.text;
                  const line = Number(hunk?.match(/\+(\d+)/)?.[1]);
                  void inspector.readFile(item.path, line ? { line, query: '' } : undefined);
                }}>打开文件 ↗</button>
                <div className={'diff-lines' + (wrap ? ' wrapped' : '')}>
                  {item.lines.map((line, lineIdx) => (
                    <div key={lineIdx} className={`diff-line ${line.type}`}>
                      {line.text}
                    </div>
                  ))}
                </div>
              </details>
            ))}
          </div>
        ) : (
          <div className="inspector-empty">
            <FileDiff size={28} strokeWidth={1.2} />
            <p>{parsedDiff.error ? '无法获取 Git 差异' : '工作区暂无未暂存修改'}</p>
            <small>{parsedDiff.error || '这里只显示 Git 跟踪文件的未暂存差异。'}</small>
          </div>
        )
      ) : (
        !error && (
          <div className="inspector-empty" role="status">
            <FileDiff size={26} />
            <p>{workspace ? '正在获取 Git 变更…' : '请先打开项目'}</p>
          </div>
        )
      )}
    </>
  );
}
