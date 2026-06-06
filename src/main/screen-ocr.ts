/**
 * Screenshot OCR — Windows.Media.Ocr on win32, graceful no-op elsewhere.
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PS_OCR = String.raw`
param([string]$ImagePath)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$path = [System.IO.Path]::GetFullPath($ImagePath)
if (-not (Test-Path -LiteralPath $path)) { exit 2 }
[Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
[Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType = WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime] | Out-Null
$file = [Windows.Storage.StorageFile]::GetFileFromPathAsync($path).GetAwaiter().GetResult()
$stream = $file.OpenAsync([Windows.Storage.FileAccessMode]::Read).GetAwaiter().GetResult()
$decoder = [Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream).GetAwaiter().GetResult()
$bitmap = $decoder.GetSoftwareBitmapAsync().GetAwaiter().GetResult()
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if ($null -eq $engine) { exit 3 }
$result = $engine.RecognizeAsync($bitmap).GetAwaiter().GetResult()
if ($null -eq $result -or [string]::IsNullOrWhiteSpace($result.Text)) { exit 4 }
Write-Output $result.Text
`;

function runPowerShell(script: string, args: readonly string[]): Promise<{ code: number; stdout: string }> {
  return new Promise((resolve) => {
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script, ...args],
      { windowsHide: true },
    );
    let stdout = '';
    child.stdout?.on('data', (chunk: Buffer | string) => {
      stdout += String(chunk);
    });
    child.on('close', (code) => {
      resolve({ code: code ?? 1, stdout: stdout.trim() });
    });
    child.on('error', () => resolve({ code: 1, stdout: '' }));
  });
}

/** Extract visible text from a PNG/JPEG screenshot path. */
export async function extractTextFromImage(imagePath: string): Promise<string | null> {
  if (process.platform !== 'win32') return null;
  if (!fs.existsSync(imagePath)) return null;

  const normalized = path.resolve(imagePath);
  const { code, stdout } = await runPowerShell(PS_OCR, ['-ImagePath', normalized]);
  if (code !== 0 || stdout.length === 0) return null;
  return stdout.replace(/\r\n/g, '\n').trim();
}
