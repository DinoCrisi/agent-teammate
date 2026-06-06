import { describe, expect, test } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AssistantMessageContent } from './AssistantMessageContent';

describe('AssistantMessageContent', () => {
  test('renders plain text and tasks block', () => {
    const content = `Here is the plan:

\`\`\`tasks
- title: Do A
  mode: claude
\`\`\`

Let me know.`;

    render(<AssistantMessageContent content={content} />);
    expect(screen.getByTestId('assistant-message-content')).toBeTruthy();
    expect(screen.getByText(/Here is the plan/)).toBeTruthy();
    expect(screen.getByTestId('task-card-list')).toBeTruthy();
    expect(screen.getByText('Do A')).toBeTruthy();
  });

  test('renders numbered choice card', () => {
    const content = `Choose:

1. Alpha
2. Beta`;

    render(<AssistantMessageContent content={content} />);
    expect(screen.getByTestId('hermes-choice-card')).toBeTruthy();
    expect(screen.getByText('Alpha')).toBeTruthy();
    expect(screen.getByText('Beta')).toBeTruthy();
  });
});
