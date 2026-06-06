import { Camera, FileText, Globe, Lightbulb, type LucideIcon } from 'lucide-react';

export interface HermesQuickAction {
  readonly icon: LucideIcon;
  readonly label: string;
  readonly prompt: string;
}

export const HERMES_QUICK_ACTIONS: readonly HermesQuickAction[] = [
  { icon: Camera, label: '分析这张截图', prompt: '请分析我提供的截图内容，给出要点与建议。' },
  { icon: FileText, label: '总结一段文字', prompt: '请总结以下文字的核心要点：\n\n' },
  { icon: Globe, label: '翻译成中文', prompt: '请将以下内容翻译成自然流畅的中文：\n\n' },
  { icon: Lightbulb, label: '解释概念', prompt: '请用通俗易懂的方式解释这个概念：\n\n' },
] as const;

export const HERMES_ISLAND_SIZE_COLLAPSED = { width: 300, height: 40 };
/** Upper bound for expanded island; actual size follows content via ResizeObserver. */
export const HERMES_ISLAND_SIZE_EXPANDED = { width: 400, height: 520 };
