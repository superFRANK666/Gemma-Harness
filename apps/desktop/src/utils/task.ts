import type { Json } from '../types';

export const taskLabels = { active: '进行中', completed: '已完成', blocked: '受阻' };
export const stepLabels = { pending: '待处理', in_progress: '进行中', completed: '已完成', blocked: '受阻' };

export interface Checkpoint {
  objective: string;
  status: keyof typeof taskLabels;
  steps: { title: string; status: keyof typeof stepLabels; result?: string }[];
  evidence: { call_id: string; claim: string }[];
  uncertainties: string[];
  next_action: string;
  blocker?: string;
}

const record = (value: unknown): value is Json => value !== null && typeof value === 'object';
const optionalText = (value: unknown) => value === undefined || typeof value === 'string';

// Historical records may have been produced by a different schema version.
export function checkpointFrom(state: unknown): Checkpoint | null {
  if (!record(state) || typeof state.objective !== 'string' || typeof state.next_action !== 'string'
    || !optionalText(state.blocker) || typeof state.status !== 'string' || !Object.hasOwn(taskLabels, state.status)
    || !Array.isArray(state.steps) || !state.steps.length || !state.steps.every(step =>
      record(step) && typeof step.title === 'string' && typeof step.status === 'string' && Object.hasOwn(stepLabels, step.status) && optionalText(step.result))
    || !Array.isArray(state.evidence) || !state.evidence.every(e =>
      record(e) && typeof e.call_id === 'string' && typeof e.claim === 'string')
    || !Array.isArray(state.uncertainties) || !state.uncertainties.every(s => typeof s === 'string')) return null;
  return state as unknown as Checkpoint;
}

export function handoff(state: Checkpoint) {
  return [
    `## ${state.objective}（${taskLabels[state.status]}）`,
    '根据模型记录整理，结论需结合工具结果核实。',
    ...state.steps.map(step => `- [${stepLabels[step.status]}] ${step.title}${step.result ? ' · ' + step.result : ''}`),
    ...state.evidence.map(e => `- 依据 · ${e.claim}（${e.call_id}）`),
    ...state.uncertainties.map(u => `- 待核实 · ${u}`),
    state.blocker && `阻碍 · ${state.blocker}`,
    state.next_action && `下一步 · ${state.next_action}`,
  ].filter(Boolean).join('\n');
}
