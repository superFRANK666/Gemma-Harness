import { ListChecks, FileDiff, Folder, Monitor } from 'lucide-react';
import type { ComponentProps } from 'react';
import type { Inspector } from '../utils/useInspector';
import InspectorFrame from './InspectorFrame';
import FilePanel from './FilePanel';
import TaskPanel from './TaskPanel';
import GitPanel from './GitPanel';
import ComputerPanel from './ComputerPanel';

type Props = ComponentProps<typeof TaskPanel> & {
  inspector: Inspector;
  chatKey: string;
  deviceName: string;
  workspaceName: string;
  onFind: () => void;
  onQuote: (snippet: string) => void;
  onOpenSettings: (tab: string) => void;
};
export default function InspectorPanel({
  inspector,
  chatKey,
  workspaceName,
  deviceName,
  onFind,
  onQuote,
  onOpenSettings,
  ...task
}: Props) {
  const { panel, setPanel } = inspector;
  return (
    <InspectorFrame>
      <div className="inspector-tabs" role="group" aria-label="详情视图">
        {(
          [
            { id: 'files', icon: <Folder size={15} />, label: '文件' },
            { id: 'task', icon: <ListChecks size={15} />, label: '任务' },
            { id: 'diff', icon: <FileDiff size={15} />, label: 'Git 变更' },
            { id: 'desktop', icon: <Monitor size={15} />, label: '电脑' },
          ] as const
        ).map(tab => (
          <button
            type="button"
            aria-pressed={panel === tab.id}
            className={panel === tab.id ? 'selected' : ''}
            key={tab.id}
            onClick={() => setPanel(tab.id)}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>
      <div id="inspector-content" className="inspector-body">
        {(panel === 'files' || inspector.file) && (
          <div className="panel-slot" hidden={panel !== 'files'}>
            <FilePanel {...{ inspector, chatKey, workspaceName, onFind, onQuote }} />
          </div>
        )}
        {(panel === 'diff' || inspector.diff.data) && (
          <div className="panel-slot" hidden={panel !== 'diff'}>
            <GitPanel inspector={inspector} />
          </div>
        )}
        {panel === 'task' && <TaskPanel key={chatKey} {...task} />}
        {panel === 'desktop' && <ComputerPanel key={inspector.computerKind} {...{ inspector, deviceName, onOpenSettings }} />}
      </div>
    </InspectorFrame>
  );
}
