import { ShieldCheck } from 'lucide-react';
import type { Json } from '../types';
import { pretty } from '../bridge';
export default function Report({ value }: { value: Json }) {
  const toolCalling = (value.toolCalling as Json | undefined)?.status;
  const template = (value.templateRendering as Json | undefined)?.status;
  const vision = value.vision as Json | undefined;
  const imageInput = (vision?.imageInput as Json | undefined)?.status;
  const imageTool = (vision?.imageToolResult as Json | undefined)?.status;
  const pills = [
    { label: '工具调用', status: toolCalling },
    { label: '模板渲染', status: template },
    { label: '图像输入', status: imageInput },
    { label: '图像工具结果', status: imageTool },
  ].filter((item): item is { label: string; status: string } => typeof item.status === 'string');

  return (
    <details className="diagnostic-report" open>
      <summary>
        <ShieldCheck size={14} />
        实际诊断结果 <span>{String(value.status || '')}</span>
      </summary>
      {pills.length > 0 && (
        <div className="diagnostic-pills">
          {pills.map(item => (
            <span key={item.label} className={`diagnostic-pill status-${item.status}`}>
              {item.label}: {item.status}
            </span>
          ))}
        </div>
      )}
      <pre>{pretty(value)}</pre>
    </details>
  );
}
