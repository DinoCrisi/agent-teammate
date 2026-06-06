/**
 * Primary display screenshot for chat attach (HermesPet ScreenCapture port).
 */

import { app, desktopCapturer, ipcMain, nativeImage, type BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

export interface ScreenCaptureResult {
  readonly ok: true;
  readonly tempPath: string;
  readonly width: number;
  readonly height: number;
}

export interface ScreenCaptureError {
  readonly ok: false;
  readonly message: string;
}

export type CaptureOutcome = ScreenCaptureResult | ScreenCaptureError;

export async function capturePrimaryDisplay(): Promise<CaptureOutcome> {
  try {
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 1920, height: 1080 },
    });
    const primary =
      sources.find((s) => s.display_id === '0:0' || s.id.toLowerCase().includes('screen')) ??
      sources[0];
    if (primary === undefined) {
      return { ok: false, message: '未找到可截取的屏幕源' };
    }
    const image = nativeImage.createFromDataURL(primary.thumbnail.toDataURL());
    if (image.isEmpty()) {
      return { ok: false, message: '截图失败（空图像）' };
    }
    const dir = path.join(app.getPath('temp'), 'teamate-screenshots');
    fs.mkdirSync(dir, { recursive: true });
    const tempPath = path.join(dir, `capture-${Date.now()}.png`);
    fs.writeFileSync(tempPath, image.toPNG());
    const size = image.getSize();
    return { ok: true, tempPath, width: size.width, height: size.height };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

function flashIslandShutter(getIsland: () => BrowserWindow | null): void {
  const win = getIsland();
  if (win === null || win.isDestroyed()) return;
  win.webContents.send('island:shutter-flash');
}

export interface ScreenshotAttachPayload {
  readonly attachNote: string;
  readonly tempPath: string;
  readonly width: number;
  readonly height: number;
  readonly ocrText?: string;
}

type ScreenCaptureHandlers = {
  readonly island: () => BrowserWindow | null;
  readonly openChat: (payload: ScreenshotAttachPayload) => void;
};

let handlers: ScreenCaptureHandlers | null = null;

async function runScreenshotAttach(): Promise<void> {
  if (handlers === null) return;
  flashIslandShutter(handlers.island);
  const result = await capturePrimaryDisplay();
  if (!result.ok) {
    const win = handlers.island();
    win?.webContents.send('island:transient-label', {
      text: result.message,
      durationMs: 2500,
    });
    return;
  }

  const { extractTextFromImage } = await import('./screen-ocr');
  const ocrText = await extractTextFromImage(result.tempPath);
  const ocrBlock =
    ocrText !== null && ocrText.length > 0
      ? `\n\n截图 OCR 文本：\n${ocrText.slice(0, 4000)}`
      : '';
  const note = `请分析这张截图（${result.width}×${result.height}）：${ocrBlock}`;
  handlers.openChat({
    attachNote: note,
    tempPath: result.tempPath,
    width: result.width,
    height: result.height,
    ocrText: ocrText ?? undefined,
  });
}

export function triggerScreenshotAttach(): void {
  void runScreenshotAttach();
}

export function registerScreenCaptureIpc(options: ScreenCaptureHandlers): void {
  handlers = options;
  ipcMain.handle('screen:capture', async () => capturePrimaryDisplay());
  ipcMain.on('screen:attach-hotkey', () => {
    void runScreenshotAttach();
  });
}
