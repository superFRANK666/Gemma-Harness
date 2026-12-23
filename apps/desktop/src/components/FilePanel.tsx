import { Search, FolderOpen, RefreshCw } from 'lucide-react';
import { useState, useEffect } from 'react';
import { basename } from '../utils/sessionEvents';
import type { Inspector } from '../utils/useInspector';
import EditorText from './EditorText';
import FileReview from './FileReview';
import DirectoryList from './DirectoryList';
import { IconButton } from './Mark';
export default function FilePanel({
  inspector,
  chatKey,
  workspaceName,
  onFind,
  onQuote,
}: {
  inspector: Inspector;
  chatKey: string;
  workspaceName: string;
  onFind: () => void;
  onQuote: (snippet: string) => void;
}) {
  const {
    workspace,
    sessionId,
    directory,
    file,
    fileText,
    saving,
    dirty,
    onReview,
    onCloseFile,
    onFileTextChange,
    saveFile,
    readFile: onReadFile,
    editorRef,
  } = inspector;
  const onSaveFile = async () => { await saveFile(); };
  const { path: currentDir, busy: inspecting } = directory;
  const [discardConfirm, setDiscardConfirm] = useState(false);
  useEffect(() => {
    if (!dirty) setDiscardConfirm(false);
  }, [dirty, file?.path]);
  function requestCloseFile() {
    if (dirty) {
      setDiscardConfirm(true);
      return;
    }
    setDiscardConfirm(false);
    onCloseFile();
  }

  return (
    <>
      <div className="inspector-heading">
        <span title={currentDir !== '.' ? currentDir : workspace}>
          {workspace
            ? currentDir && currentDir !== '.'
              ? `${workspaceName} / ${currentDir}`
              : workspaceName
            : '项目文件'}
        </span>
        <IconButton label="搜索项目代码" disabled={!workspace} onClick={onFind}>
          <Search size={14} />
        </IconButton>
        {!file && (
          <IconButton
            label="刷新文件"
            disabled={inspecting || !workspace}
            onClick={() => void directory.list(currentDir)}
          >
            <RefreshCw size={14} className={inspecting ? 'spin' : ''} />
          </IconButton>
        )}
      </div>
      {file ? (
        <div className="file-editor">
          <div className="file-editor-bar">
            <button type="button" disabled={saving} onClick={requestCloseFile}>
              ← 文件
            </button>
            <span title={file.path}>
              <strong>{basename(file.path)}</strong>
              {dirty && (
                <em className="file-dirty-badge" title="有未保存的修改">
                  ● 未保存
                </em>
              )}
            </span>
            <button
              type="button"
              className={dirty ? 'is-dirty' : ''}
              disabled={!dirty || saving}
              onClick={() => void onSaveFile()}
            >
              {saving ? '保存中…' : '保存'}
            </button>
          </div>
          {discardConfirm && (
            <div className="file-discard-bar" role="status">
              <span>有未保存修改</span>
              <button
                type="button"
                className="text-danger"
                disabled={saving}
                onClick={() => {
                  setDiscardConfirm(false);
                  onCloseFile();
                }}
              >
                放弃修改
              </button>
              <button type="button" onClick={() => setDiscardConfirm(false)}>
                继续编辑
              </button>
            </div>
          )}
          <EditorText
            editor={editorRef}
            key={file.path}
            path={file.path}
            text={fileText}
            match={dirty ? undefined : file.match}
            dirty={dirty}
            saving={saving}
            onSave={onSaveFile}
            onChange={onFileTextChange}
            onQuote={onQuote}
          >
            <FileReview
              key={chatKey}
              file={file}
              text={fileText}
              saving={saving}
              sessionId={sessionId}
              onApply={onReview}
            />
          </EditorText>
        </div>
      ) : workspace ? (
        <DirectoryList {...{ directory, workspaceName, onReadFile }} />
      ) : (
        <div className="inspector-empty">
          <FolderOpen size={26} />
          <p>尚未打开项目</p>
          <small>从左侧项目栏打开文件夹后，即可浏览与编辑文件。</small>
        </div>
      )}
    </>
  );
}
