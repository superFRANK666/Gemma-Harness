import { useMultilineInput } from '../utils/useMultilineInput';
import WorkbenchDialog from './WorkbenchDialog';
import { IconButton } from './Mark';
import { useListMenu } from '../utils/useListMenu';
import { useLayoutEffect, useRef, useState } from 'react';
import type { ClipboardEvent, DragEvent, RefObject } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ImageUp,
  FileCode2,
  MessagesSquare,
  Quote,
  ShieldCheck,
  ImagePlus,
  Loader2,
  Plus,
  Square,
  X,
} from 'lucide-react';
import type { ImageAttachment } from '../types';
import { basename, formatBytes } from '../utils/sessionEvents';
import { QueueElapsed } from './PerformancePanel';

function messageHint(workspace: string) {
  if (!workspace) return '描述你的任务，或先连接模型、选择项目…';
  const name = basename(workspace);
  const chars = Array.from(name);
  // Keep both ends so folders with a common prefix remain distinguishable.
  const label = chars.length > 12 ? chars.slice(0, 6).join('') + '…' + chars.slice(-5).join('') : name;
  return '向 Gemma 描述任务 · ' + label;
}

const contextOptions = [
  { id: 'file', label: '引用项目文件', icon: FileCode2, hint: '预览文件后插入草稿' },
  { id: 'selection', label: '引用代码选区', icon: Quote, hint: '插入编辑器中的选区' },
  { id: 'image', label: '添加图片', icon: ImagePlus, hint: '选择或粘贴 PNG、JPEG' },
  { id: 'quote', label: '引用历史消息', icon: MessagesSquare, hint: '从消息或收藏中选择' },
] as const;

function fitDraft(el: HTMLTextAreaElement) {
  el.style.height = '';
  if (!el.value) return;
  el.style.height = 'auto';
  el.style.height = el.scrollHeight + 'px';
}

export default function Composer({
  inputRef,
  input,
  attachments,
  workspace,
  running,
  terminalBusy,
  pendingDraft,
  projectBusy,
  modelReadOnly,
  status,
  queueSince,
  chatAtBottom,
  onInputChange,
  onAddImages,
  onRemoveAttachment,
  onContext,
  nextAction, hasFile, onSend,
  onStop,
  onJumpLatest,
}: {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  input: string;
  attachments: ImageAttachment[];
  workspace: string;
  running: boolean;
  terminalBusy: boolean;
  pendingDraft: boolean;
  projectBusy: boolean;
  modelReadOnly: boolean;
  status: string;
  queueSince: number | null;
  chatAtBottom: boolean;
  onInputChange: (value: string) => void;
  onAddImages: (files: File[]) => Promise<void>;
  onRemoveAttachment: (index: number) => void;
  onContext: (kind: 'file' | 'selection' | 'quote') => void;
  nextAction: string;
  hasFile: boolean;
  onSend: () => Promise<void>;
  onStop: () => Promise<void>;
  onJumpLatest: () => void;
}) {
  useMultilineInput(inputRef);
  const { root, menu, setMenu, navigate } = useListMenu();
  function choose(kind: 'image' | 'file' | 'selection' | 'quote') {
    setMenu(null);
    if (kind === 'image') imageInputRef.current?.click();
    else onContext(kind);
  }
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const [preview, setPreview] = useState<ImageAttachment | null>(null);
  useLayoutEffect(() => {
    if (inputRef.current) fitDraft(inputRef.current);
  }, [input, inputRef]);

  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (width === el.clientWidth) return;
      width = el.clientWidth;
      fitDraft(el);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [inputRef]);

  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const items = event.clipboardData?.items;
    if (!items || running) return;
    const files: File[] = [];
    for (const item of items) {
      if (item.kind === 'file' && (item.type === 'image/png' || item.type === 'image/jpeg')) {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
    if (files.length > 0) {
      event.preventDefault();
      void onAddImages(files);
    }
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    if (event.dataTransfer?.types?.includes('Files')) {
      event.preventDefault();
      if (!running) setDragging(true);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    setDragging(false);
    const files = Array.from(event.dataTransfer?.files || []);
    if (files.length > 0) {
      event.preventDefault();
      if (!running) void onAddImages(files);
    }
  }

  return (
    <div className="composer-dock">
      {!chatAtBottom && (
        <button type="button" className="jump-latest" onClick={onJumpLatest}>
          <ArrowDown size={13} />
          回到最新
        </button>
      )}
      <div className="composer-area">
        <div
          className={`composer ${running ? 'is-running' : ''} ${dragging ? 'is-dragging' : ''}`}
          onDragOver={handleDragOver}
          onDragLeave={e => {
            if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) setDragging(false);
          }}
          onDrop={handleDrop}
        >
          {dragging && <div className="drop-hint"><ImageUp size={22} />松开以添加图片</div>}
          <textarea
            readOnly={pendingDraft}
            ref={inputRef}
            aria-label="消息"
            title="Enter 发送，Shift + Enter 换行"
            placeholder={messageHint(workspace)}
            value={input}
            onChange={e => onInputChange(e.target.value)}
            onPaste={handlePaste}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void onSend();
              }
            }}
            rows={2}
          />
          {attachments.length > 0 && (
            <div className="composer-attachments">
              {attachments.map((image, index) => (
                <span className="attachment-chip" key={`${image.name}-${index}`}>
                  <button
                    type="button"
                    className="attachment-preview"
                    aria-label={'预览图片 ' + image.name}
                    onClick={() => setPreview(image)}
                  >
                    <img src={image.dataUrl} alt="" className="attachment-thumb" />
                    <span className="attachment-meta">
                      <span className="attachment-name">{image.name}</span>
                      <small>{formatBytes(image.size)}</small>
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`移除图片 ${image.name}`}
                    onClick={() => onRemoveAttachment(index)}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="composer-toolbar">
            <div
              className="composer-actions"
              ref={root}
              onKeyDown={event => navigate(event, 'add')}
            >
              <button
                type="button"
                disabled={running || projectBusy}
                onClick={() => setMenu(menu ? null : 'add')}
                aria-expanded={!!menu}
                aria-controls={menu ? 'add-context' : undefined}
              >
                <Plus size={16} /> 添加上下文 <ChevronDown size={13} />
              </button>
              {menu && (
                <div className="context-options" data-menu id="add-context" role="group" aria-label="添加上下文">
                  {contextOptions.map(({ id, label, icon: Icon, hint }) => {
                    const needsProject = !workspace && (id === 'file' || id === 'selection');
                    return (
                      <button
                        key={id}
                        type="button"
                        disabled={needsProject}
                        aria-label={label}
                        title={needsProject ? '请先打开项目' : hint}
                        onClick={() => choose(id)}
                      >
                        <Icon size={17} />
                        <span>{label}<small>{needsProject ? '请先打开项目' : id === 'selection' && !hasFile ? '先打开文件并选中代码' : hint}</small></span>
                      </button>
                    );
                  })}
                </div>
              )}
              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg"
                multiple
                hidden
                aria-label="选择图片"
                onChange={e => {
                  const files = Array.from(e.currentTarget.files || []);
                  e.currentTarget.value = '';
                  void onAddImages(files);
                }}
              />
            </div>
            <div className="composer-meta">
              <span className={`composer-status ${status === '就绪' ? 'is-idle' : ''}`}>
                {running && <Loader2 size={11} className="spin" />}
                {status === '就绪' ? (
                  <>
                    {modelReadOnly && <ShieldCheck size={13} />}
                    {modelReadOnly ? '只读分析' : ''}
                  </>
                ) : (
                  <>
                    <span role="status">{status}</span>
                    <QueueElapsed since={queueSince} />
                  </>
                )}
              </span>
              {running ? (
                <button
                  type="button"
                  className="send-button stop"
                  aria-label="停止"
                  onClick={() => void onStop()}
                >
                  <Square size={14} fill="currentColor" />
                </button>
              ) : (
                <button
                  type="button"
                  className={'send-button' + (nextAction ? ' setup-action' : '')}
                  aria-label={nextAction ? '下一步 · ' + nextAction : '发送'}
                  title={nextAction || "发送消息 (Enter)"}
                  disabled={(!nextAction && !input.trim() && attachments.length === 0) || terminalBusy || projectBusy}
                  onClick={() => void onSend()}
                >
                  {nextAction || <ArrowUp size={19} />}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
      {preview && attachments.includes(preview) && (
        <WorkbenchDialog label="图片预览" className="image-preview" onClose={() => setPreview(null)}>
          <div>
            <header>
              <strong title={preview.name}>{preview.name}</strong>
              <small>{formatBytes(preview.size)}</small>
              <IconButton label="关闭预览" onClick={() => setPreview(null)}><X size={17} /></IconButton>
            </header>
            <img src={preview.dataUrl} alt={preview.name} />
          </div>
        </WorkbenchDialog>
      )}
    </div>
  );
}
