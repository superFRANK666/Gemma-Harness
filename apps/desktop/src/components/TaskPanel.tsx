import { useMemo, useState } from 'react';
import {
  AlertCircle, ArrowUpRight, CheckCircle2, Circle, CircleDot,
  ClipboardList, Copy, Link2, ListChecks,
} from 'lucide-react';
import type { Activity, Json } from '../types';
import { toolState } from '../utils/sessionEvents';
import { handoff, stepLabels, taskLabels, type Checkpoint } from '../utils/task';

const filters = { all: '全部', files: '文件操作', attention: '需留意' };
const stepIcons = { pending: Circle, in_progress: CircleDot, completed: CheckCircle2, blocked: AlertCircle };
const PAGE = 32;

function toolTarget(item: Activity) {
  // Keep commands, tool output and file contents inside the original card.
  if (!item.name?.startsWith('file_') || !item.args || item.args.length > 32_768) return '';
  try {
    const args: Json = JSON.parse(item.args);
    return typeof args.path === 'string' ? args.path : '';
  } catch {
    return '';
  }
}

function findEvidence(tools: Activity[], callId: string) {
  const matches = tools.filter(item => item.operationId === callId || item.callId === callId);
  if (matches.length !== 1 || matches[0].name === 'task_checkpoint') return null;
  const item = matches[0];
  return ['done', 'empty'].includes(toolState(item).tone) ? item : null;
}

export default function TaskPanel({ checkpoint, activities, onJump, notify }: {
  checkpoint: Checkpoint | null;
  activities: Activity[];
  onJump: (item: Activity) => void;
  notify: (message: string) => void;
}) {
  const [filter, setFilter] = useState<keyof typeof filters>('all');
  const [limit, setLimit] = useState(PAGE);
  const tools = useMemo(() => activities.filter(item => item.role === 'tool').reverse(), [activities]);
  const visible = useMemo(() => {
    if (filter === 'files') return tools.filter(t => t.name?.startsWith('file_'));
    if (filter === 'attention') return tools.filter(t => ['warn', 'error'].includes(toolState(t).tone));
    return tools;
  }, [filter, tools]);
  const completed = checkpoint?.steps.filter(s => s.status === 'completed').length ?? 0;

  async function copySummary() {
    if (!checkpoint) return;
    try {
      await navigator.clipboard.writeText(handoff(checkpoint));
      notify('已复制交接摘要');
    } catch {
      notify('无法写入剪贴板，请检查系统权限');
    }
  }

  return (
    <div className="task-panel" aria-label="会话任务">
      {checkpoint ? (
        <section className="task-plan">
          <div className="task-heading">
            <span><ListChecks size={15} />模型最近记录</span>
            <button type="button" onClick={copySummary} title="复制交接摘要" aria-label="复制交接摘要">
              <Copy size={13} /> 复制摘要
            </button>
          </div>
          <h3>{checkpoint.objective}</h3>
          <div className={`task-progress ${checkpoint.status}`}>
            <span>{taskLabels[checkpoint.status]}</span>
            <progress aria-label="已完成步骤" value={completed} max={checkpoint.steps.length} />
            <span>{completed} / {checkpoint.steps.length}</span>
          </div>
          <ol>
            {checkpoint.steps.map((step, index) => {
              const Icon = stepIcons[step.status];
              return (
                <li key={index} className={step.status}>
                  <Icon size={14} aria-label={stepLabels[step.status]} />
                  <div>{step.title}{step.result && <small>{step.result}</small>}</div>
                </li>
              );
            })}
          </ol>
          {checkpoint.blocker && <p className="blocked"><b>受阻</b> {checkpoint.blocker}</p>}
          {checkpoint.next_action && <p><b>下一步</b> {checkpoint.next_action}</p>}
          {checkpoint.uncertainties.map((text, index) => <p key={index}><b>待核实</b> {text}</p>)}
          {checkpoint.evidence.length > 0 && <h4>引用的工具记录</h4>}
          {checkpoint.evidence.map((evidence, index) => {
            const item = findEvidence(tools, evidence.call_id);
            return (
              <button type="button" className="task-evidence" key={index} disabled={!item}
                title={evidence.call_id} onClick={() => item && onJump(item)}>
                <Link2 size={13} />
                <span>{evidence.claim}<small>{item?.name ?? '无法唯一定位有效结果'}</small></span>
                {item && <ArrowUpRight size={13} />}
              </button>
            );
          })}
          <small>进度由模型记录，请结合原始结果核实。</small>
        </section>
      ) : (
        <div className="task-empty">
          <ClipboardList size={22} strokeWidth={1.5} />
          <strong>暂无任务计划</strong>
          <small>模型记录多步任务后，这里会显示步骤、阻碍和下一步。</small>
        </div>
      )}
      <section className="task-log">
        <div className="task-heading">工具记录 · {visible.length}</div>
        <div className="task-filters" role="group" aria-label="筛选工具记录">
          {(Object.keys(filters) as (keyof typeof filters)[]).map(key => (
            <button type="button" aria-pressed={filter === key} key={key}
              onClick={() => { setFilter(key); setLimit(PAGE); }}>{filters[key]}</button>
          ))}
        </div>
        {visible.length === 0 && <small>{tools.length ? '没有符合筛选条件的记录' : '模型调用过的工具会出现在这里。'}</small>}
        {visible.slice(0, limit).map(item => {
          const state = toolState(item);
          const target = toolTarget(item);
          return (
            <button type="button" key={item.id} className={`task-tool tone-${state.tone}`}
              onClick={() => onJump(item)} title={target || item.name}>
              <span>{item.name}{target && <small>{target}</small>}</span>
              <em>{state.label}</em>
            </button>
          );
        })}
        {visible.length > limit && (
          <button type="button" className="task-more" onClick={() => setLimit(limit + PAGE)}>更多记录</button>
        )}
      </section>
    </div>
  );
}
