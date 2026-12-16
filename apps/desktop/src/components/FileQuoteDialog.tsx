import { ArrowLeft, FileCode2, RefreshCw, X } from 'lucide-react';
import { api } from '../bridge';
import { describeQuote } from '../utils/editor';
import { useDirectory, useToolResult } from '../utils/useToolResult';
import type { Inspector } from '../utils/useInspector';
import DirectoryList from './DirectoryList';
import WorkbenchDialog from './WorkbenchDialog';
import { IconButton } from './Mark';

type Props = {
  inspector: Inspector;
  workspaceName: string;
  deviceName: string;
  onInsert: (text: string) => void;
  onClose: () => void;
};
type Preview = { path: string; text: string; truncated: boolean; unsaved: boolean };

export default function FileQuoteDialog({ inspector, workspaceName, deviceName, onInsert, onClose }: Props) {
  const { sessionId, workspace, file, fileText, dirty } = inspector;
  const scope = JSON.stringify([workspace, sessionId, deviceName]);
  const preview = useToolResult<Preview>(scope);
  const directory = useDirectory(scope, sessionId, true);
  const selection = preview.data;
  async function read(path: string) {
    await preview.load(async () => {
      const unsaved = file?.path === path && dirty;
      // Never read a whole multi-megabyte file into a draft. Prefer the open editor's changes.
      const result = unsaved
        ? { content: fileText.slice(0, 16001), has_more: fileText.length > 16001 }
        : await api('execute_tool', {
            name: 'file_read_chunk',
            sessionId,
            args: { path, offset: 0, limit: 32000, encoding: 'utf8' },
          });
      if (typeof result.content !== 'string' || result.content.includes('\0'))
        throw new Error('请选择 UTF-8 文本文件。');
      const chars = Array.from(result.content.replace(/\r\n?/g, '\n'));
      if (!chars.length) throw new Error('此文件为空。');
      return {
        path,
        text: chars.slice(0, 8000).join(''),
        truncated: !!result.has_more || chars.length > 8000,
        unsaved,
      };
    });
  }
  return (
    <WorkbenchDialog className="find-dialog file-quote-dialog" label="引用项目文件" onClose={onClose}>
      <div className="find-inner">
        <header className="find-tabs">
          {selection ? (
            <IconButton label="返回文件列表" onClick={preview.clear}>
              <ArrowLeft size={16} />
            </IconButton>
          ) : (
            <FileCode2 size={16} />
          )}
          <strong>引用项目文件</strong>
          <IconButton label="关闭文件引用" onClick={onClose}>
            <X size={16} />
          </IconButton>
        </header>
        <div className="find-options">
          <span title={workspace}>
            {deviceName} · {workspaceName} / {selection?.path ?? directory.path}
          </span>
          {!selection && (
            <IconButton
              label="刷新引用目录"
              disabled={directory.busy || preview.busy}
              onClick={() => void directory.list(directory.path)}
            >
              <RefreshCw size={14} />
            </IconButton>
          )}
        </div>
        {preview.error && (
          <p className="tool-error" role="alert">
            {preview.error}
          </p>
        )}
        {preview.busy ? (
          <p role="status">正在读取文件…</p>
        ) : selection ? (
          <>
            <pre className="quote-preview">{selection.text}</pre>
            <footer className="quote-footer">
              <small>
                {selection.unsaved ? '包含未保存的修改 · ' : ''}
                {selection.truncated ? '仅引用前 8000 个字符' : '引用以上正文'}，发送前可编辑
              </small>
              <button
                type="button"
                className="primary-button"
                onClick={() =>
                  onInsert(
                    describeQuote(selection.path, selection.text, selection.unsaved, selection.truncated),
                  )
                }
              >
                插入草稿
              </button>
            </footer>
          </>
        ) : (
          <DirectoryList directory={directory} workspaceName={workspaceName} onReadFile={read} />
        )}
      </div>
    </WorkbenchDialog>
  );
}
