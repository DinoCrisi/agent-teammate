import { describe, expect, test } from 'vitest';
import { parseTasksYaml, splitMessageSegments, stripTasksBlocks } from './planned-task';

describe('parseTasksYaml', () => {
  test('parses list items with fields', () => {
    const tasks = parseTasksYaml(`
- title: Review PR
  mode: claude
  priority: high
- title: Ship fix
  agent: @worker
`);
    expect(tasks).toHaveLength(2);
    expect(tasks[0]?.title).toBe('Review PR');
    expect(tasks[0]?.mode).toBe('claude');
    expect(tasks[0]?.priority).toBe('high');
    expect(tasks[1]?.mode).toBe('@worker');
  });

  test('supports inline dash titles', () => {
    const tasks = parseTasksYaml('- Quick task\n- Another one');
    expect(tasks.map((t) => t.title)).toEqual(['Quick task', 'Another one']);
  });
});

describe('splitMessageSegments', () => {
  test('splits text and tasks blocks', () => {
    const content = `Here is the plan:

\`\`\`tasks
- title: Do A
  mode: claude
\`\`\`

Let me know.`;
    const segments = splitMessageSegments(content);
    expect(segments.some((s) => s.kind === 'text')).toBe(true);
    const taskSeg = segments.find((s) => s.kind === 'tasks');
    expect(taskSeg?.tasks).toHaveLength(1);
  });
});

describe('stripTasksBlocks', () => {
  test('splits numbered choices in plain text', () => {
    const segments = splitMessageSegments(`Pick one:

1. Option A
2. Option B
3. Option C`);

    const choiceSeg = segments.find((s) => s.kind === 'choices');
    expect(choiceSeg?.choices).toEqual(['Option A', 'Option B', 'Option C']);
  });

  test('removes fenced tasks', () => {
    const out = stripTasksBlocks('Hello\n```tasks\n- title: X\n```\nBye');
    expect(out).not.toContain('```tasks');
    expect(out).toContain('Hello');
    expect(out).toContain('Bye');
  });
});
