/**
 * Settings page — app-level preferences (Multica `settings`).
 */

import { isPersistenceBridgeAvailable } from '../persistence-bridge';
import { isRuntimeBridgeAvailable } from '../runtime-bridge';
import { Badge } from '../components/ui/badge';
import { Card } from '../components/ui/card';

export function SettingsView(): JSX.Element {
  const persistence = isPersistenceBridgeAvailable();
  const runtime = isRuntimeBridgeAvailable();

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4" data-testid="settings-view">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">设置</h2>
        <p className="text-sm text-muted-foreground">
          应用级选项。智能体配置请前往 Agents 页。
        </p>
      </div>

      <Card className="divide-y divide-border p-0">
        <Row label="持久化" testId="settings-persistence">
          <Badge variant={persistence ? 'success' : 'secondary'}>
            {persistence ? 'SQLite (Electron)' : '内存 (浏览器)'}
          </Badge>
        </Row>
        <Row label="Runtime 桥接" testId="settings-runtime">
          <Badge variant={runtime ? 'success' : 'secondary'}>
            {runtime ? '已连接' : '不可用'}
          </Badge>
        </Row>
        <Row label="版本" testId="settings-version">
          <span className="text-sm text-muted-foreground">0.1.0</span>
        </Row>
      </Card>
    </div>
  );
}

function Row(props: {
  readonly label: string;
  readonly testId: string;
  readonly children: React.ReactNode;
}): JSX.Element {
  return (
    <div
      className="flex items-center justify-between px-4 py-3 text-sm"
      data-testid={props.testId}
    >
      <span>{props.label}</span>
      {props.children}
    </div>
  );
}
