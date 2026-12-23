import { ArrowLeft, Braces, ChevronRight, File, FileCode2, FileImage, FileText, Folder, FolderOpen, Settings2 } from 'lucide-react';
import type { Inspector } from '../utils/useInspector';
import { basename, parentDir } from '../utils/sessionEvents';
import { DIRECTORY_PAGE_SIZE } from '../utils/editor';
import type { Json } from '../types';

function FileGlyph({ name }: { name: string }) {
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '';
  if (/^(json|jsonc|toml|yaml|yml)$/.test(ext)) return <Braces className="glyph-data" size={16} />;
  if (/^(ts|tsx|js|jsx|mjs|py|rs|go|cpp|java|html|css|vue|svelte|swift)$/.test(ext))
    return <FileCode2 className="glyph-code" size={16} />;
  if (/^(png|jpeg|jpg|svg|webp|gif|avif)$/.test(ext)) return <FileImage className="glyph-image" size={16} />;
  if (/^(md|txt|mdx|rst)$/.test(ext)) return <FileText className="glyph-text" size={16} />;
  return name.startsWith('.') ? <Settings2 size={16} /> : <File size={16} />;
}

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
              const name = basename(entryLabel);
              return (
                <button
                  type="button"
                  key={entryPath}
                  disabled={inspecting}
                  title={entryPath}
                  aria-label={entryPath}
                  onClick={() => (isDir ? void list(entryPath) : void onReadFile(entryPath))}
                >
                  {isDir ? <Folder size={16} className="glyph-folder" /> : <FileGlyph name={name} />}
                  <span>{name}</span>
                  {isDir && <ChevronRight size={13} className="file-enter" />}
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
