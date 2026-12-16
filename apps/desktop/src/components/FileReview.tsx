import { useEffect, useRef, useState } from 'react';
import { GitCompare, Loader2, X } from 'lucide-react';
import { mergeDraft, positionEditor, readSnapshot, type OpenFileState } from '../utils/editor';
import WorkbenchDialog from './WorkbenchDialog';

interface Review {
  disk: OpenFileState;
  proposal: string | null;
}

export default function FileReview({
  file,
  text,
  sessionId,
  saving,
  onApply,
}: {
  file: OpenFileState;
  text: string;
  sessionId?: string;
  saving: boolean;
  onApply: (disk: OpenFileState, draft: string) => void;
}) {
  const revision = useRef(0);
  const [open, setOpen] = useState(false);
  const original = useRef<HTMLTextAreaElement>(null);
  const edited = useRef<HTMLTextAreaElement>(null);
  const [source, setSource] = useState<'disk' | 'base' | 'draft'>('disk');
  const [review, setReview] = useState<Review | null>(null);
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  useEffect(
    () => () => {
      revision.current++;
    },
    [],
  );

  function close() {
    revision.current++;
    setOpen(false);
    setReview(null);
    setPreview('');
    setError('');
    setSource('disk');
  }

  async function compare() {
    const request = ++revision.current;
    setOpen(true);
    try {
      const disk = await readSnapshot(file.path, sessionId);
      if (request !== revision.current) return;
      const proposal = mergeDraft(file.text, text, disk.text);
      setReview({ disk, proposal });
      setPreview(proposal ?? text);
    } catch (reason) {
      if (request === revision.current) setError(reason instanceof Error ? reason.message : String(reason));
    }
  }

  const changed = review && review.disk.hash !== file.hash;
  const reference = source === 'disk' ? (review?.disk.text ?? '') : source === 'base' ? file.text : text;

  function locateDifference() {
    let start = 0;
    while (start < reference.length && reference[start] === preview[start]) start++;
    // A difference can be in the second UTF-16 code unit of an emoji.
    if (start > 0 && /[\uD800-\uDBFF]/.test(reference[start - 1])) start--;
    edited.current?.focus();
    for (const field of [original.current, edited.current]) {
      if (!field) continue;
      const newline = field.value.indexOf('\n', start);
      positionEditor(field, { start, end: newline < 0 ? field.value.length : newline });
    }
  }
  return (
    <>
      <button
        type="button"
        className="review-trigger"
        disabled={saving}
        onClick={() => void compare()}
        aria-label="对比磁盘版本"
        title="对比磁盘版本，合并到编辑器"
      >
        <GitCompare size={13} /> 对比磁盘
      </button>
      {open && (
        <WorkbenchDialog label="对比磁盘版本" className="review-dialog" onClose={close}>
          <div className="review-inner">
            <header>
              <GitCompare size={17} /> 对比磁盘版本
              <button type="button" aria-label="关闭对比" onClick={close}>
                <X size={16} />
              </button>
            </header>
            <code title={file.path}>{file.path}</code>
            {error ? (
              <p role="alert">{error}</p>
            ) : !review ? (
              <p role="status">
                <Loader2 className="spin" size={14} /> 正在读取文件…
              </p>
            ) : (
              <>
                <p role="status" className={review.proposal === null ? 'review-warning' : ''}>
                  {!changed
                    ? '磁盘版本未变，可以对照原文调整草稿。'
                    : review.proposal === null
                      ? '两边的改动范围有重叠。右侧保留你的草稿，请对照最新磁盘内容手动合并。'
                      : review.disk.text === text
                        ? '磁盘上的文字与当前草稿一致。'
                        : '磁盘版本已变化。右侧是按行合并的建议，请核对后再采用。'}
                </p>
                <div className="review-columns">
                  <div>
                    <div className="review-heading">
                      <button
                        type="button"
                        aria-pressed={source === 'disk'}
                        onClick={() => setSource('disk')}
                      >
                        最新磁盘
                      </button>
                      {changed && (
                        <button
                          type="button"
                          aria-pressed={source === 'base'}
                          onClick={() => setSource('base')}
                        >
                          原始版本
                        </button>
                      )}
                      {changed && text !== file.text && (
                        <button
                          type="button"
                          aria-pressed={source === 'draft'}
                          onClick={() => setSource('draft')}
                        >
                          我的原稿
                        </button>
                      )}
                    </div>
                    <textarea
                      ref={original}
                      aria-label="对照原文"
                      readOnly
                      wrap="off"
                      spellCheck={false}
                      value={reference}
                    />
                  </div>
                  <div>
                    <div className="review-heading">
                      编辑合并草稿
                      <button type="button" disabled={reference === preview} onClick={locateDifference}>
                        {reference === preview ? '两侧一致' : '定位首处差异'}
                      </button>
                    </div>
                    <textarea
                      ref={edited}
                      aria-label="合并草稿"
                      wrap="off"
                      spellCheck={false}
                      value={preview}
                      onChange={event => setPreview(event.target.value)}
                    />
                  </div>
                </div>
                <footer>
                  <span>仅更新编辑器，稍后保存才会替换磁盘内容。</span>
                  <button type="button" onClick={close}>
                    取消
                  </button>
                  <button
                    type="button"
                    className="review-apply"
                    disabled={!changed && preview === text}
                    onClick={() => {
                      onApply(review.disk, preview);
                      close();
                    }}
                  >
                    采用草稿
                  </button>
                </footer>
              </>
            )}
          </div>
        </WorkbenchDialog>
      )}
    </>
  );
}
