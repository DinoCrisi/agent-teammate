  test('island shell renders Hermes island pill only', async ({ page }) => {
    await page.goto('/?shell=island');
    await expect(page.getByTestId('hermes-island')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('hermes-island-pill')).toBeVisible();
    await expect(page.getByTestId('hermes-chat-panel')).toHaveCount(0);
  });

  test('chat shell renders Hermes chat panel', async ({ page }) => {
    await page.goto('/?shell=chat');
    await expect(page.getByTestId('hermes-chat-window')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('hermes-chat-panel')).toBeVisible();
    await expect(page.getByTestId('hermes-chat-input')).toBeVisible();
    await expect(page.getByRole('heading', { name: '在线 AI' })).toBeVisible();
  });
