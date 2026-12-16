import { Settings2 } from 'lucide-react';
import type { Connection, EngineConfiguration, Json } from '../types';
import ContextLengthSelect from './ContextLengthSelect';
interface Props {
  connection: Connection;
  managed: boolean;
  engine: EngineConfiguration;
  engineLocked: boolean;
  engineStatus: Json | null;
  busy: string;
  updateEngine: (fields: Partial<EngineConfiguration>) => void;
  updateConnection: (fields: Partial<Connection>) => void;
}
export default function InferenceSettings({
  connection,
  managed,
  engine,
  engineLocked,
  engineStatus,
  busy,
  updateEngine,
  updateConnection,
}: Props) {
  const effectiveBackend = managed ? 'llama_cpp' : connection.backend || 'auto';
  return (
    <div className="settings-card">
      <h3>
        <Settings2 size={16} />
        推理设置
      </h3>
      <div className="field-row">
        <label>
          {managed ? '上下文长度' : '实际加载上下文'}
          <ContextLengthSelect
            key={connection.id}
            disabled={!!busy || (managed && engineLocked)}
            value={managed ? engine.contextLength : connection.contextLength}
            onChange={contextLength => {
              if (managed) {
                updateEngine({ contextLength });
              } else {
                updateConnection({
                  contextLength,
                  ...(connection.maxOutputTokens && connection.maxOutputTokens > contextLength / 2
                    ? { maxOutputTokens: null }
                    : {}),
                });
              }
            }}
          />
          <small>
            {managed
              ? '由本地引擎加载时应用，启动后自动同步。运行中需先停止再修改。'
              : '应与推理服务的加载配置一致，不是模型理论上限。'}
          </small>
        </label>
        {managed && (
          <label>
            服务地址
            <input
              aria-label="服务地址"
              readOnly
              value={engineStatus?.running ? connection.baseUrl : `http://127.0.0.1:${engine.port}`}
            />
            <small>由 Harness 自动管理；模型 ID 为 gemma-local。</small>
          </label>
        )}
      </div>

      <div className="field-row">
        <label>
          模型系列
          <select
            aria-label="模型系列"
            value={connection.modelFamily || 'auto'}
            onChange={e =>
              updateConnection({
                modelFamily: e.target.value,
                thinkingMode: 'auto',
              })
            }
          >
            <option value="auto">自动识别（未认证）</option>
            <option value="gemma4">Gemma 4</option>
            <option value="gemma3">Gemma 3</option>
            <option value="gemma3n">Gemma 3n</option>
            <option value="functiongemma">FunctionGemma</option>
            <option value="other">其他模型（含 CodeGemma）</option>
          </select>
        </label>
        <label>
          推理后端
          <select
            aria-label="推理后端"
            value={effectiveBackend}
            disabled={managed}
            onChange={e =>
              updateConnection({
                backend: e.target.value,
                thinkingMode: 'auto',
                ...(e.target.value !== 'llama_cpp' ? { topK: null, minP: null } : {}),
              })
            }
          >
            <option value="auto">自动识别</option>
            <option value="llama_cpp">llama.cpp</option>
            <option value="lmstudio">LM Studio</option>
            <option value="other">其他兼容服务</option>
          </select>
        </label>
      </div>

      {(connection.modelFamily === 'functiongemma' ||
        ((!connection.modelFamily || connection.modelFamily === 'auto') &&
          /function[-_]?gemma/i.test(connection.model))) && (
        <p className="settings-intro">
          FunctionGemma 专门用于工具选择；复杂参数、多步任务和最终答案需要实测，不应视为通用编程模型。
        </p>
      )}

      <div className="field-row">
        <label>
          思考模式
          <select
            aria-label="思考模式"
            value={connection.thinkingMode || 'auto'}
            onChange={e =>
              updateConnection({
                thinkingMode: e.target.value as Connection['thinkingMode'],
              })
            }
          >
            <option value="auto">由后端控制</option>
            <option value="on">开启（Gemma 4 / llama.cpp）</option>
            <option value="off">关闭（Gemma 4 / llama.cpp）</option>
          </select>
          <small>显式开关仅用于 Gemma 4 的 llama.cpp Chat Completions；其他后端请选自动。</small>
        </label>
        <label>
          单次最大输出 token
          <input
            aria-label="单次最大输出 token"
            type="number"
            min={256}
            max={Math.floor(connection.contextLength / 2)}
            placeholder="自动"
            value={connection.maxOutputTokens ?? ''}
            onChange={e =>
              updateConnection({
                maxOutputTokens: e.target.value ? Number(e.target.value) : null,
              })
            }
          />
          <small>包含后端生成的思考内容；上限为已加载上下文的一半。</small>
        </label>
      </div>

      <details className="sampling-settings">
        <summary>采样参数 · 可选</summary>
        <p className="settings-intro">留空使用服务默认值。显示的是请求值，实际应用情况取决于后端。</p>
        <div className="field-row">
          <label>
            Temperature
            <input
              aria-label="Temperature"
              type="number"
              min={0}
              max={2}
              step="0.05"
              placeholder="服务默认"
              value={connection.temperature ?? ''}
              onChange={e =>
                updateConnection({
                  temperature: e.target.value === '' ? null : Number(e.target.value),
                })
              }
            />
          </label>
          <label>
            Top P
            <input
              aria-label="Top P"
              type="number"
              min={0.01}
              max={1}
              step="0.01"
              placeholder="服务默认"
              value={connection.topP ?? ''}
              onChange={e =>
                updateConnection({
                  topP: e.target.value === '' ? null : Number(e.target.value),
                })
              }
            />
          </label>
        </div>
        <div className="field-row">
          <label>
            Top K
            <input
              aria-label="Top K"
              type="number"
              min={0}
              max={65536}
              placeholder="服务默认"
              disabled={effectiveBackend !== 'llama_cpp' || connection.protocol === 'responses'}
              value={connection.topK ?? ''}
              onChange={e =>
                updateConnection({
                  topK: e.target.value === '' ? null : Number(e.target.value),
                })
              }
            />
          </label>
          <label>
            Min P
            <input
              aria-label="Min P"
              type="number"
              min={0}
              max={1}
              step="0.01"
              placeholder="服务默认"
              disabled={effectiveBackend !== 'llama_cpp' || connection.protocol === 'responses'}
              value={connection.minP ?? ''}
              onChange={e =>
                updateConnection({
                  minP: e.target.value === '' ? null : Number(e.target.value),
                })
              }
            />
          </label>
        </div>
        <label className="field">
          Seed
          <input
            aria-label="Seed"
            type="number"
            min={0}
            max={4294967294}
            placeholder="服务默认"
            disabled={connection.protocol === 'responses'}
            value={connection.seed ?? ''}
            onChange={e =>
              updateConnection({
                seed: e.target.value === '' ? null : Number(e.target.value),
              })
            }
          />
        </label>
        <div className="action-row">
          <button
            type="button"
            className="secondary-button"
            disabled={effectiveBackend !== 'llama_cpp' || connection.protocol === 'responses'}
            onClick={() =>
              updateConnection({
                temperature: 1,
                topP: 0.95,
                topK: 64,
                minP: 0,
              })
            }
          >
            使用 Gemma 4 对照采样
          </button>
          <button
            type="button"
            className="secondary-button"
            disabled={effectiveBackend !== 'llama_cpp' || connection.protocol === 'responses'}
            onClick={() =>
              updateConnection({
                temperature: 0,
                topP: 1,
                topK: 1,
                minP: 0,
              })
            }
          >
            贪心采样对照
          </button>
          <button
            type="button"
            className="secondary-button"
            onClick={() =>
              updateConnection({
                temperature: null,
                topP: null,
                topK: null,
                minP: null,
                seed: null,
              })
            }
          >
            恢复服务默认
          </button>
        </div>
        <small>
          Gemma 4 对照的 Temperature、Top P、Top K 采用 Google 建议值，另将 Min P 设为
          0；贪心采样仅供对比，不保证工具调用。Top K / Min P 仅用于 llama.cpp Chat
          Completions；不同量化或衍生权重需要实测。
        </small>
      </details>
    </div>
  );
}
