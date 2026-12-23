import { useEffect, useState, type ComponentProps } from 'react';
import { ChevronDown, HardDrive, Terminal } from 'lucide-react';
import type { Connection } from '../types';
import PerformancePanel, { contextUsage } from './PerformancePanel';
import UpdateControl, { type UpdateController } from './UpdateControl';

type Props = Omit<ComponentProps<typeof PerformancePanel>, 'onClose'> & {
  deviceName: string;
  connection?: Connection;
  missingConnection: boolean;
  modelId: string;
  terminalOpen: boolean;
  onToggleTerminal: () => void;
  onSettings: (page: 'devices' | 'models') => void;
  update?: UpdateController;
};

export default function StatusBar({
  deviceName,
  connection,
  missingConnection,
  modelId,
  terminalOpen,
  onToggleTerminal,
  onSettings,
  update,
  usage,
  metrics,
  queueSince,
  queueWaitMs,
  status,
  compaction,
}: Props) {
  const [showPerformance, setShowPerformance] = useState(false);
  const { percentage, nearlyFull } = contextUsage(usage);
  const { open: updateOpen, setOpen: setUpdateOpen, phase } = update ?? {};
  const performanceOpen = showPerformance && !updateOpen;

  useEffect(() => {
    if ((!updateOpen && !performanceOpen) || phase === 'installing') return;
    function dismiss(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return;
      if (document.querySelector('dialog[open], [aria-modal="true"], .context-options')) return;
      event.preventDefault();
      if (updateOpen) setUpdateOpen?.(false);
      else setShowPerformance(false);
    }
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, [updateOpen, setUpdateOpen, phase, performanceOpen]);

  const contextLabel = `${Math.round(usage.context / 1024)}K`;

  return (
    <>
      {performanceOpen && (
        <PerformancePanel
          usage={usage}
          metrics={metrics}
          queueSince={queueSince}
          queueWaitMs={queueWaitMs}
          status={status}
          compaction={compaction}
          onClose={() => setShowPerformance(false)}
        />
      )}

      <footer className="statusbar">
        <div>
          <button
            type="button"
            className={terminalOpen ? 'is-active' : ''}
            aria-expanded={terminalOpen}
            onClick={onToggleTerminal}
          >
            <Terminal size={13} />
            终端
          </button>
          <span className="statusbar-divider" />
          <button
            type="button"
            className="status-device"
            title={'当前执行设备 · ' + deviceName + '，管理默认设备'}
            aria-label={'执行设备 ' + deviceName}
            onClick={() => onSettings('devices')}
          >
            <HardDrive size={13} />
            <span>{deviceName}</span>
          </button>
          <button
            type="button"
            className="statusbar-connection"
            aria-label={modelId ? '查看模型设置' : '配置模型'}
            title={
              modelId
                ? modelId + ' · 连接：' + connection?.name + ' · 已配置，当前连接状态未知'
                : missingConnection
                  ? '原连接已移除'
                  : '尚未配置模型'
            }
            onClick={() => onSettings('models')}
          >
            <span className={'status-dot ' + (modelId ? 'configured' : '')} />
            <span>{modelId || (missingConnection ? '原连接已移除' : '模型未配置')}</span>
          </button>
        </div>
        <div>
          <button
            type="button"
            className="performance-toggle"
            aria-label="推理性能与上下文"
            aria-expanded={performanceOpen}
            aria-controls={performanceOpen ? 'performance-panel' : undefined}
            onClick={() => {
              if (updateOpen) setUpdateOpen?.(false);
              setShowPerformance(!performanceOpen);
            }}
            title={
              usage.budget
                ? `输入预算 ${usage.budget.toLocaleString()}，实际加载上下文 ${usage.context.toLocaleString()}`
                : '查看上下文预算、真实用量与最近请求性能'
            }
          >
            <svg className={'context-ring' + (nearlyFull ? ' nearly-full' : '')}
              width="16" height="16" viewBox="0 0 20 20" fill="none" strokeWidth="2.6" aria-hidden="true">
              <circle cx="10" cy="10" r="7.5" stroke="var(--line-strong)" />
              <circle cx="10" cy="10" r="7.5" stroke="currentColor" pathLength="100"
                strokeDasharray="100" strokeDashoffset={100 - percentage} transform="rotate(-90 10 10)" />
            </svg>
            {usage.estimated ? '约 ' : ''}
            {usage.input.toLocaleString()} /{' '}
            {usage.budget ? `${usage.budget.toLocaleString()} 输入` : contextLabel}
            <ChevronDown size={12} className="performance-chevron" />
          </button>
          {update && <UpdateControl update={update} />}
        </div>
      </footer>
    </>
  );
}
