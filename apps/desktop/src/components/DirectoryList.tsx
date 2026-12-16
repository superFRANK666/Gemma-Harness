import { ArrowLeft, FileCode2, Folder, FolderOpen } from 'lucide-react';
import type { Inspector } from '../utils/useInspector';
import { basename, parentDir } from '../utils/sessionEvents';
import { DIRECTORY_PAGE_SIZE } from '../utils/editor';
import type { Json } from '../types';
export default function DirectoryList({
  directory,
  workspaceName,
  onReadFile,
}: {
  directory: Inspector['directory'];
  workspaceName: string;
  onReadFile: (path: string) => void;
}) {
  const { files, path: currentDir, busy: inspecting, list, error } = directory;
  const entries = Array.isArray(files?.entries) ? (files.entries as Json[]) : [];
  const offset = typeof files?.offset === 'number' ? files.offset : 0;
  const parent = parentDir(currentDir);

  return (
    <>
      {error && (
        <p role="alert" className="tool-error">
          {error}
        </p>
      )}
      {files ? (
        <div className="file-list" key={`${currentDir}:${offset}`}>
          {(offset > 0 || files.has_more === true) && (
            <div className="file-pagination">
              <button
                type="button"
                disabled={inspecting || !offset}
                onClick={() => void list(currentDir, Math.max(0, offset - DIRECTORY_PAGE_SIZE))}
              >
                上一页
              </button>
              <span>{entries.length ? `${offset + 1} – ${offset + entries.length}` : '本页无文件'}</span>
              <button
                type="button"
                disabled={inspecting || !files.has_more || !entries.length}
                onClick={() => void list(currentDir, offset + entries.length)}
              >
                下一页
              </button>
            </div>
          )}
          {parent !== null && (
            <button
              type="button"
              className="file-parent-button"
              disabled={inspecting}
              onClick={() => void list(parent)}
            >
              <ArrowLeft size={14} />
              <span>返回上级 ({parent === '.' ? workspaceName : parent})</span>
            </button>
          )}
          {entries.length > 0 ? (
            entries.map(entry => {
              const isDir = Boolean(
                entry.directory || entry.is_dir || entry.isDir || entry.kind === 'directory',
              );
              const entryPath = String(entry.path || entry.name);
              const entryLabel = String(entry.name || entry.path);
              return (
                <button
                  type="button"
                  key={entryPath}
                  disabled={inspecting}
                  title={entryPath}
                  aria-label={entryPath}
                  onClick={() => (isDir ? void list(entryPath) : void onReadFile(entryPath))}
                >
                  {isDir ? <Folder size={14} /> : <FileCode2 size={14} />}
                  <span>{basename(entryLabel)}</span>
                </button>
              );
            })
          ) : (
            <div className="inspector-empty compact">
              <FolderOpen size={24} strokeWidth={1.2} />
              <p>{offset ? '目录内容可能已变化，请返回上一页' : '目录为空'}</p>
            </div>
          )}
        </div>
      ) : (
        !error && (
          <div className="inspector-empty" role="status">
            <FolderOpen size={24} />
            <p>正在读取目录…</p>
          </div>
        )
      )}
    </>
  );
}
