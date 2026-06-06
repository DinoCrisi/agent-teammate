/**

 * Agents management page — inline ConfigPanel (Multica `agents`).

 */



import type { AgentConfig } from '../../shared/types';

import type { ConfigStore } from '../../configuration';

import { ConfigPanel } from './ConfigPanel';



export interface AgentsViewProps {

  readonly configStore: ConfigStore;

  readonly onChatWithAgent?: (config: AgentConfig) => void;

}



export function AgentsView(props: AgentsViewProps): JSX.Element {

  return (

    <div className="mx-auto max-w-4xl" data-testid="agents-view">

      <div className="mb-4">

        <h2 className="text-lg font-semibold tracking-tight">Agents</h2>

        <p className="text-sm text-muted-foreground">

          配置蜂群工作者的人设、API、Skills 与 Plugins。CLI 智能体可点击侧边栏或列表中的聊天按钮直接对话。

        </p>

      </div>

      <ConfigPanel store={props.configStore} onChatWithAgent={props.onChatWithAgent} />

    </div>

  );

}

