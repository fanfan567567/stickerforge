import { execFile } from 'child_process';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

export interface DouyinSendResult {
  ok: boolean;
  sent: number;
  requested: number;
  failed: number;
  error?: string;
}

/**
 * 抖音电脑版（8.8.1）没有从本地文件添加收藏表情的入口：
 *  - 表情面板「爱心收藏」里没有 ＋；
 *  - 给当前聊天发送的本地 GIF 会以图片消息出现，右键菜单只有 回复/复制/分享/多选/下载/撤回/删除；
 *  - 只有「收藏表情」面板里已有的表情可以右键移除。
 * 因此软件做的是：把选中的表情（保持多帧动画的 GIF）逐个粘贴到抖音当前在聊的聊天窗口，
 * 自动点掉「发送给 …」的发送确认框，让它们真正作为动图发出去；用户在手机上打开这个会话，
 * 长按该动图即可添加到抖音表情收藏（或在支持该菜单的版本里右键 → 添加到表情）。
 */
const DOUYIN_SEND_SCRIPT = String.raw`
param([Parameter(Mandatory=$true)][string]$ListFile, [Parameter(Mandatory=$true)][string]$ShotPath)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
using System.Threading;
public class SfDySend {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint flags);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern void SwitchToThisWindow(IntPtr h, bool alt);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L,T,R,B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, UIntPtr e);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr e);
  public static IntPtr FindDy() {
    var pids = new System.Collections.Generic.HashSet<uint>();
    foreach (var p in System.Diagnostics.Process.GetProcessesByName("douyin")) pids.Add((uint)p.Id);
    IntPtr best = IntPtr.Zero; long bestArea = 0;
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      uint p; GetWindowThreadProcessId(h, out p);
      if (!pids.Contains(p)) return true;
      var c = new StringBuilder(256); GetClassName(h, c, 256);
      if (!c.ToString().Contains("Chrome_WidgetWin")) return true;
      var t = new StringBuilder(256); GetWindowText(h, t, 256);
      if (t.ToString().Length == 0) return true;
      RECT r; GetWindowRect(h, out r);
      long w = r.R - r.L, hh = r.B - r.T;
      if (w < 800 || hh < 500) return true;
      long area = w * hh;
      if (area > bestArea) { bestArea = area; best = h; }
      return true;
    }, IntPtr.Zero);
    return best;
  }
  public static string Focus(IntPtr h) {
    ShowWindow(h, 9);
    SetWindowPos(h, (IntPtr)(-1), 0, 0, 0, 0, 0x0001 | 0x0002);
    SwitchToThisWindow(h, false);
    SetForegroundWindow(h);
    Thread.Sleep(300);
    if (GetForegroundWindow() != h) {
      keybd_event(0x12, 0, 0, UIntPtr.Zero); Thread.Sleep(40); keybd_event(0x12, 0, 2, UIntPtr.Zero);
      SwitchToThisWindow(h, false); SetForegroundWindow(h); Thread.Sleep(300);
    }
    return "ok";
  }
  public static void Unpin(IntPtr h) { SetWindowPos(h, (IntPtr)(-2), 0, 0, 0, 0, 0x0001 | 0x0002); }
  public static string RectStr(IntPtr h) { RECT r; GetWindowRect(h, out r); return r.L + "," + r.T + "," + (r.R - r.L) + "," + (r.B - r.T); }
  public static void Click(int x, int y) {
    SetCursorPos(x, y); Thread.Sleep(140);
    mouse_event(2, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(65); mouse_event(4, 0, 0, 0, UIntPtr.Zero);
  }
  public static void Key(byte vk) {
    keybd_event(vk, 0, 0, UIntPtr.Zero); Thread.Sleep(45); keybd_event(vk, 0, 2, UIntPtr.Zero);
  }
  public static void KeyCombo(byte mod, byte vk) {
    keybd_event(mod, 0, 0, UIntPtr.Zero); Thread.Sleep(30); keybd_event(vk, 0, 0, UIntPtr.Zero); Thread.Sleep(40);
    keybd_event(vk, 0, 2, UIntPtr.Zero); keybd_event(mod, 0, 2, UIntPtr.Zero);
  }
}
"@

$ocrAvailable = $false
$engine = $null
$asTaskGeneric = $null
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime]
  $null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
  $null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType=WindowsRuntime]
  $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation' + [char]96 + '1' })[0]
  $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
  if ($null -ne $engine) { $ocrAvailable = $true }
} catch { $ocrAvailable = $false }

function Await-Op($op, $type) {
  $m = $asTaskGeneric.MakeGenericMethod($type)
  $t = $m.Invoke($null, @($op))
  $t.Wait(-1) | Out-Null
  return $t.Result
}

function Get-OcrItems([string]$imgPath) {
  $out = @()
  if (-not $ocrAvailable) { return $out }
  try {
    $file = Await-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync($imgPath)) ([Windows.Storage.StorageFile])
    $stream = Await-Op ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $decoder = Await-Op ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Await-Op ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $result = Await-Op ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    foreach ($line in $result.Lines) {
      $norm = ($line.Text -replace '\s', '')
      if ($norm.Length -eq 0) { continue }
      $minX = 1e9; $minY = 1e9; $maxX = -1.0; $maxY = -1.0
      foreach ($w in $line.Words) {
        $r = $w.BoundingRect
        if ($r.X -lt $minX) { $minX = $r.X }
        if ($r.Y -lt $minY) { $minY = $r.Y }
        if (($r.X + $r.Width) -gt $maxX) { $maxX = $r.X + $r.Width }
        if (($r.Y + $r.Height) -gt $maxY) { $maxY = $r.Y + $r.Height }
      }
      $out += [pscustomobject]@{ Text = $norm; X = [double]$minX; Y = [double]$minY; W = [double]($maxX - $minX); H = [double]($maxY - $minY) }
    }
    try { $stream.Dispose() } catch { }
  } catch { }
  return $out
}

function Save-WinShot([int]$left, [int]$top, [int]$w, [int]$h, [string]$path) {
  $bmp = New-Object System.Drawing.Bitmap($w, $h)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($left, $top, 0, 0, (New-Object System.Drawing.Size($w, $h)))
  $g.Dispose()
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}

function Set-GifClipboard([string]$file) {
  $do = New-Object System.Windows.Forms.DataObject
  $do.SetData('FileDrop', [string[]]@($file))
  $uri = ([System.Uri]$file).AbsoluteUri
  $frag = '<img src="' + $uri + '" />'
  $htmlDoc = '<html><body><!--StartFragment-->' + $frag + '<!--EndFragment--></body></html>'
  $crlf = [string]([char]13) + [string]([char]10)
  $pre = "Version:0.9" + $crlf + "StartHTML:0000000000" + $crlf + "EndHTML:0000000000" + $crlf + "StartFragment:0000000000" + $crlf + "EndFragment:0000000000" + $crlf
  $preBytes = [System.Text.Encoding]::UTF8.GetByteCount($pre)
  $docBytes = [System.Text.Encoding]::UTF8.GetByteCount($htmlDoc)
  $sm = '<!--StartFragment-->'; $em = '<!--EndFragment-->'
  $startPos = $htmlDoc.IndexOf($sm) + $sm.Length
  $endPos = $htmlDoc.IndexOf($em)
  $startFragByte = $preBytes + [System.Text.Encoding]::UTF8.GetByteCount($htmlDoc.Substring(0, $startPos))
  $endFragByte = $preBytes + [System.Text.Encoding]::UTF8.GetByteCount($htmlDoc.Substring(0, $endPos))
  $headerFmt = "Version:0.9" + $crlf + "StartHTML:{0:D10}" + $crlf + "EndHTML:{1:D10}" + $crlf + "StartFragment:{2:D10}" + $crlf + "EndFragment:{3:D10}" + $crlf
  $header = $headerFmt -f $preBytes, ($preBytes + $docBytes), $startFragByte, $endFragByte
  $ms = New-Object System.IO.MemoryStream(,[System.Text.Encoding]::UTF8.GetBytes($header + $htmlDoc))
  $do.SetData('HTML Format', $false, $ms)
  $do.SetData('UnicodeText', $uri)
  $bytes = [System.IO.File]::ReadAllBytes($file)
  $ms2 = New-Object System.IO.MemoryStream(,$bytes)
  $do.SetData('image/gif', $false, $ms2)
  [System.Windows.Forms.Clipboard]::SetDataObject($do, $true)
}

$files = @(Get-Content -LiteralPath $ListFile -Encoding UTF8 | Where-Object { $_.Trim().Length -gt 0 })
$requested = $files.Count
$sent = 0
$failed = 0
$err = ''
$hwnd = [IntPtr]::Zero

if ($requested -eq 0) {
  $err = 'EMPTY_LIST'
} elseif (-not $ocrAvailable) {
  $err = 'NO_OCR'
} else {
  try {
    $hwnd = [SfDySend]::FindDy()
    if ($hwnd -eq [IntPtr]::Zero) { throw 'NO_DOUYIN_WINDOW' }
    [SfDySend]::Focus($hwnd) | Out-Null
    $parts = ([SfDySend]::RectStr($hwnd)).Split(',')
    $L = [int]$parts[0]; $T = [int]$parts[1]; $W = [int]$parts[2]; $H = [int]$parts[3]
    Save-WinShot $L $T $W $H $ShotPath
    $first = @(Get-OcrItems $ShotPath)
    $chatOpen = $false
    foreach ($it in $first) {
      if ($it.Text -match '发送消息' -or $it.Text -match '输入消息') { $chatOpen = $true; break }
    }
    if (-not $chatOpen) {
      throw 'NO_CHAT_OPEN'
    }
    $inputX = $L + [int]($W - 300)
    $inputY = $T + [int]($H - 52)
    $fallbackSendX = $L + [int]($W - 110)
    $fallbackSendY = $T + [int]($H - 542)
    foreach ($f in $files) {
      $done = $false
      try {
        [SfDySend]::Focus($hwnd) | Out-Null
        Set-GifClipboard $f
        Start-Sleep -Milliseconds 200
        [SfDySend]::Click($inputX, $inputY)
        Start-Sleep -Milliseconds 350
        [SfDySend]::KeyCombo(0x11, 0x56)
        Start-Sleep -Milliseconds 1400
        Save-WinShot $L $T $W $H $ShotPath
        $items = @(Get-OcrItems $ShotPath)
        $btn = $null
        foreach ($it in $items) {
          if ($it.Text -match '^发送' -and $it.Text -notmatch '消息' -and $it.Y -gt ($H * 0.35) -and $it.Y -lt ($H * 0.72)) {
            if ($null -eq $btn -or $it.Y -gt $btn.Y) { $btn = $it }
          }
        }
        if ($null -ne $btn) {
          $sx = $L + [int]($btn.X + $btn.W / 2.0)
          $sy = $T + [int]($btn.Y + $btn.H / 2.0)
          [SfDySend]::Click($sx, $sy)
        } else {
          [SfDySend]::Click($fallbackSendX, $fallbackSendY)
        }
        Start-Sleep -Milliseconds 1800
        Save-WinShot $L $T $W $H $ShotPath
        $after = @(Get-OcrItems $ShotPath)
        $dialogStill = $false
        $chatVisible = $false
        foreach ($it in $after) {
          if ($it.Text -match '发送给' -and $it.Y -lt ($H * 0.6)) { $dialogStill = $true }
          if ($it.Text -match '发送消息' -or $it.Text -match '输入消息') { $chatVisible = $true }
        }
        if ($dialogStill -or -not $chatVisible) {
          # Give the dialog one more chance using the fixed position.
          [SfDySend]::Click($fallbackSendX, $fallbackSendY)
          Start-Sleep -Milliseconds 1800
          Save-WinShot $L $T $W $H $ShotPath
          $after2 = @(Get-OcrItems $ShotPath)
          $dialogStill = $false; $chatVisible = $false
          foreach ($it in $after2) {
            if ($it.Text -match '发送给' -and $it.Y -lt ($H * 0.6)) { $dialogStill = $true }
            if ($it.Text -match '发送消息' -or $it.Text -match '输入消息') { $chatVisible = $true }
          }
        }
        if (-not $dialogStill -and $chatVisible) { $done = $true }
        else {
          # Dismiss any leftover dialog so the next sticker starts clean.
          [SfDySend]::Key(0x1B)
          Start-Sleep -Milliseconds 300
        }
      } catch { $done = $false }
      if ($done) { $sent++ } else { $failed++ }
      Start-Sleep -Milliseconds 500
    }
  } catch {
    $err = $_.Exception.Message
  } finally {
    if ($hwnd -ne [IntPtr]::Zero) { try { [SfDySend]::Unpin($hwnd) } catch { } }
  }
}

$outObj = [pscustomobject]@{
  ok = ($err -eq '' -and $sent -gt 0)
  sent = $sent
  requested = $requested
  failed = $failed
  ocr = $ocrAvailable
  error = $err
}
Write-Output ($outObj | ConvertTo-Json -Compress)
`;

function errorMessageFor(code: string): string {
  switch (code) {
    case 'NO_DOUYIN_WINDOW': return '没有找到已登录的抖音电脑版：请先打开抖音并保持窗口开启后重试';
    case 'NO_CHAT_OPEN': return '抖音当前没有打开聊天窗口：请先在抖音点开任意一个聊天会话（建议用自己的小号或文件传输会话），再重试';
    case 'NO_OCR': return '当前系统缺少 OCR 文字识别组件，无法自动点击抖音的发送确认按钮';
    case 'EMPTY_LIST': return '没有可发送的表情文件';
    default: return code || '批量发送到抖音失败';
  }
}

/** Sends GIF files one by one into the currently open Douyin chat (keeps animation). */
export function runDouyinSendBatch(gifFiles: string[]): Promise<DouyinSendResult> {
  const requested = gifFiles.length;
  if (requested === 0) {
    return Promise.resolve({ ok: false, sent: 0, requested: 0, failed: 0, error: '没有可发送的表情文件' });
  }
  if (process.platform !== 'win32') {
    return Promise.resolve({ ok: false, sent: 0, requested, failed: requested, error: '仅支持 Windows 版抖音' });
  }
  return new Promise((resolvePromise) => {
    const dir = join(tmpdir(), `StickerForge-dy-send-${Date.now()}`);
    const listFile = join(dir, 'files.txt');
    const shotPath = join(dir, 'dy-shot.png');
    const scriptPath = join(dir, 'dy-send.ps1');
    const cleanup = () => { try { rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ } };
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(listFile, '\uFEFF' + gifFiles.join('\r\n'), 'utf8');
      writeFileSync(scriptPath, '\uFEFF' + DOUYIN_SEND_SCRIPT, 'utf8');
    } catch (err: any) {
      cleanup();
      resolvePromise({ ok: false, sent: 0, requested, failed: requested, error: err?.message || '无法创建临时脚本' });
      return;
    }
    const psExe = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    execFile(
      psExe,
      ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-ListFile', listFile, '-ShotPath', shotPath],
      { timeout: 480000, windowsHide: true },
      (err, stdout, stderr) => {
        cleanup();
        const outText = String(stdout || '').trim();
        let parsed: any = null;
        const lines = outText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        for (let i = lines.length - 1; i >= 0; i--) {
          if (lines[i].startsWith('{') && lines[i].endsWith('}')) {
            try { parsed = JSON.parse(lines[i]); break; } catch { /* keep looking */ }
          }
        }
        if (!parsed) {
          const detail = String(stderr || err?.message || '').split('\n').find(l => l.trim())?.trim() || '';
          resolvePromise({
            ok: false, sent: 0, requested, failed: requested,
            error: detail ? `自动操作抖音失败：${detail.slice(0, 160)}` : '自动操作抖音失败，请确认抖音已登录并打开了一个聊天会话',
          });
          return;
        }
        const sent = Math.max(0, Number(parsed.sent) || 0);
        const failed = Math.max(0, Number(parsed.failed) || 0);
        const rawError = parsed.error ? String(parsed.error) : '';
        if (rawError) {
          resolvePromise({ ok: false, sent, requested, failed, error: errorMessageFor(rawError) });
          return;
        }
        if (sent === 0) {
          resolvePromise({
            ok: false, sent: 0, requested, failed, error: '未能把表情发送到抖音当前聊天：请确认抖音已打开一个聊天会话、窗口没有被遮挡后重试。',
          });
          return;
        }
        resolvePromise({ ok: true, sent, requested, failed });
      },
    );
  });
}
