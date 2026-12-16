import { FileDiff, RefreshCw } from 'lucide-react';
import { useMemo } from 'react';
import { parseGitDiffResult } from '../utils/sessionEvents';
import { IconButton } from './Mark';
import type { Inspector } from '../utils/useInspector';
export default function GitPanel({ inspector }: { inspector: Inspector }) {
  const { workspace, diff, loadDiff } = inspector;
  const { busy: inspecting, data, error } = diff;
  const parsedDiff = useMemo(() => (data ? parseGitDiffResult(data) : null), [data]);
  return (
    <>
      {' '}
      <div className="inspector-heading">
        <span>未暂存变更</span>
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
              <section className="diff-file" key={`${item.path}-${idx}`}>
                <header className="diff-file-header" title={item.path}>
                  <span>{item.path}</span>
                  <small>
                    +{item.additions} -{item.deletions}
                  </small>
                </header>
                <div className="diff-lines">
                  {item.lines.map((line, lineIdx) => (
                    <div key={lineIdx} className={`diff-line ${line.type}`}>
                      {line.text}
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="inspector-empty">
            <FileDiff size={28} strokeWidth={1.2} />
            <p>{parsedDiff.error ? '无法获取 Git 差异' : '工作区暂无未暂存修改'}</p>
            <small>{parsedDiff.error || '当前目录没有未暂存的变更'}</small>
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
