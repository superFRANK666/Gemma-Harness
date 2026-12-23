import { useMemo } from 'react';
import { ArrowRight, Code2, Cpu, FolderOpen, ListChecks, History, Plus, ShieldCheck, ArrowUpRight } from 'lucide-react';
import WelcomeArt from './WelcomeArt';
import type { Session } from '../types';

const starterCards = [
  {
    icon: Code2,
    title: '梳理项目结构',
    sub: '了解架构与改进方向',
    prompt: '请先检查这个项目的结构和说明，概括当前架构，再给出最值得改进的地方。',
  },
  {
    icon: ListChecks,
    title: '了解如何运行与测试',
    sub: '查找启动命令与测试入口',
    prompt: '请只读检查项目说明与脚本，列出本地启动和测试步骤，先不要执行命令。',
  },
];

const analysisCards = [
  {
    icon: Code2,
    title: '梳理项目结构',
    sub: '定位入口和关键模块',
    prompt: '请只读检查项目，梳理入口、模块关系和数据流，并列出对应文件位置。',
  },
  {
    icon: ShieldCheck,
    title: '审查代码质量',
    sub: '检查边界条件和测试覆盖',
    prompt: '请只读检查项目，列出代码质量风险、文件位置和需要验证的问题。',
  },
];

interface Props {
  modelReadOnly: boolean;
  modelConfigured: boolean;
  workspaceName: string;
  workspace: string;
  deviceId: string;
  remoteDefault: boolean;
  sessions: Session[];
  current: Session | null;
  onOpenSession: (session: Session) => void;
  onOpenModels: () => void;
  onSelectWorkspace: () => void;
  onChoosePrompt: (prompt: string) => void;
}

export default function WelcomeView({
  modelReadOnly,
  modelConfigured,
  workspaceName,
  workspace,
  deviceId,
  remoteDefault,
  sessions,
  current,
  onOpenSession,
  onOpenModels,
  onSelectWorkspace,
  onChoosePrompt,
}: Props) {
  const recent = useMemo(() => {
    const matches: Session[] = [];
    if (!current && workspace)
      for (const item of sessions) {
        if (item.workspace === workspace && item.deviceId === deviceId) matches.push(item);
        if (matches.length === 1) break;
      }
    return matches;
  }, [current, workspace, deviceId, sessions]);
  if (current)
    return (
      <div className="welcome project-home">
        <p className="eyebrow">历史会话</p>
        <h1>{current.title}</h1>
        <p className="welcome-description">
          这条会话尚无消息。{!modelConfigured ? '原来的模型连接不可用，请检查设置。' : '可以从下方输入任务。'}
        </p>
      </div>
    );
  const ready = modelConfigured && !!workspace;
  if (!ready)
    return (
      <div className="welcome first-run">
        <WelcomeArt />
        <h1>{workspace ? '为项目选择模型' : modelConfigured ? '打开一个项目' : '开始使用 Harness'}</h1>
        <p className="welcome-description">
          {!modelConfigured && !workspace
            ? '选择项目并连接模型，顺序不限。可以先写下问题。'
            : workspace
              ? '选择本地模型或连接已有服务，即可开始会话。'
              : remoteDefault
                ? '选择远端执行设备共享的目录。'
                : '选择工作目录，或从侧栏继续最近的项目。'}
        </p>
        <div className="setup-progress">
          <span>{workspace ? '✓ ' + workspaceName : '1　选择项目'}</span>
          <span>{modelConfigured ? '✓ 模型已配置' : '2　连接模型'}</span>
        </div>
        <div className="setup-path">
          {!modelConfigured && (
            <button type="button" onClick={onOpenModels} aria-label="配置模型">
              <Cpu size={20} />
              <span>配置模型<small>本地模型或 API 服务</small></span>
              <ArrowRight size={16} />
            </button>
          )}
          {!workspace && (
            <button type="button" onClick={onSelectWorkspace} aria-label={remoteDefault ? '选择远端项目' : '选择项目'}>
              <FolderOpen size={20} />
              <span>{remoteDefault ? '选择远端项目' : '选择项目'}<small>{remoteDefault ? '浏览共享目录' : '打开本机工作目录'}</small></span>
              <ArrowRight size={16} />
            </button>
          )}
        </div>
        <div className="local-note">
          <ShieldCheck size={14} />
          会话保存在本机，发送的内容由所选模型处理。
        </div>
      </div>
    );

  return (
    <div className="welcome project-home">
      <div className="project-intro">
        <WelcomeArt compact />
        <div className="home-kicker"><FolderOpen size={15} />{recent.length ? '继续上次' : '当前项目'}</div>
        <h1 title={workspace}>{recent[0]?.title || workspaceName || workspace}</h1>
        <p className="welcome-description">
          {modelReadOnly
            ? '模型只读，可检索文件和会话。手动编辑与终端仍可用。'
            : recent.length ? '回到上次的对话，或在下方开始新的任务。' : '描述任务，或选择下方示例插入草稿。'}
        </p>
      </div>
      {recent.length > 0 && (
        <section className="continue-project">

          {recent.map(item => (
            <button
              type="button"
              key={item.id}
              onClick={() => onOpenSession(item)}
              aria-label={'继续会话 ' + item.title}
            >
              <History size={14} />
              <span>继续会话</span>
              <time>{item.updatedAt.slice(0, 10)}</time>
              <ArrowUpRight size={15} />
            </button>
          ))}
        </section>
      )}
      <h2>示例任务</h2>
      <div className="starter-grid">
        {(modelReadOnly ? analysisCards : starterCards).map(({ icon: Icon, title, sub, prompt }) => (
          <button
            type="button"
            className="starter-card"
            key={title}
            title={'插入示例 · ' + prompt}
            onClick={() => onChoosePrompt(prompt)}
          >
            <span className="starter-icon">
              <Icon size={19} />
            </span>
            <strong>{title}</strong>
            <small>{sub}</small>
            <Plus size={15} aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  );
}
