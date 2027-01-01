import { execFile } from 'child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

export interface QqAutoFavoriteResult {
  ok: boolean;
  added: number;
  requested: number;
  capacityLimited: boolean;
  capacityAllowed: number;
  error?: string;
}

/**
 * Experimental QQ auto-favorite.
 *
 * Uses the real QQ 9.9.x flow we verified on Windows:
 *   聊天窗口 😊 → 面板底部 ♡ 收藏 → 左上角 ＋ → 文件选择框粘贴带引号的多文件路径 → 回车
 * QQ then validates quota; if the free quota is smaller than the selection it shows
 * "收藏表情空间不足…调整选择至 N 张以内". We OCR the QQ window to read N, dismiss the
 * prompt, reopen the picker and retry with the first N files once.
 */
const AUTO_FAVORITE_SCRIPT = String.raw`
param([Parameter(Mandatory=$true)][string]$ListFile, [Parameter(Mandatory=$true)][string]$ShotPath)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
using System.Threading;
public class SfQqAuto {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint flags);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern void SwitchToThisWindow(IntPtr h, bool alt);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L,T,R,B; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X,Y; }
  [StructLayout(LayoutKind.Sequential)] public struct WINDOWPLACEMENT { public int length; public int flags; public int showCmd; public POINT ptMinPosition; public POINT ptMaxPosition; public RECT rcNormalPosition; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool GetWindowPlacement(IntPtr h, ref WINDOWPLACEMENT p);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, UIntPtr e);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr e);
  static System.Collections.Generic.HashSet<uint> QqPids() {
    var pids = new System.Collections.Generic.HashSet<uint>();
    foreach (var p in System.Diagnostics.Process.GetProcessesByName("QQ")) pids.Add((uint)p.Id);
    return pids;
  }
  public static IntPtr FindQq() {
    var pids = QqPids();
    IntPtr best = IntPtr.Zero; long bestArea = 0;
    EnumWindows((h, l) => {
      uint p; GetWindowThreadProcessId(h, out p);
      if (!pids.Contains(p)) return true;
      var c = new StringBuilder(256); GetClassName(h, c, 256);
      if (c.ToString() != "Chrome_WidgetWin_1") return true;
      var t = new StringBuilder(256); GetWindowText(h, t, 256);
      if (t.Length == 0) return true;
      RECT r; GetWindowRect(h, out r);
      long w = r.R - r.L, hh = r.B - r.T; if (w <= 0 || hh <= 0) return true;
      // Minimized windows have an off-screen rect (-32000); score by their restored size instead
      // so the real QQ main window wins over smaller auxiliary windows while minimized.
      var wp = new WINDOWPLACEMENT(); wp.length = Marshal.SizeOf(typeof(WINDOWPLACEMENT));
      if (GetWindowPlacement(h, ref wp)) {
        long nw = wp.rcNormalPosition.R - wp.rcNormalPosition.L;
        long nh = wp.rcNormalPosition.B - wp.rcNormalPosition.T;
        if (nw > 0 && nh > 0) { w = nw; hh = nh; }
      }
      if (w * hh > bestArea) { bestArea = w * hh; best = h; }
      return true;
    }, IntPtr.Zero);
    return best;
  }
  public static IntPtr FindPicker() {
    var pids = QqPids();
    IntPtr best = IntPtr.Zero;
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      uint p; GetWindowThreadProcessId(h, out p);
      if (!pids.Contains(p)) return true;
      var c = new StringBuilder(128); GetClassName(h, c, 128);
      if (c.ToString() != "#32770") return true;
      var t = new StringBuilder(256); GetWindowText(h, t, 256);
      string title = t.ToString();
      if (title.Contains("请选择") || title.Contains("打开") || title.Contains("选择")) { best = h; return false; }
      return true;
    }, IntPtr.Zero);
    return best;
  }
  public static string Focus(IntPtr h) {
    ShowWindow(h, 9);
    SetWindowPos(h, (IntPtr)(-1), 0, 0, 0, 0, 0x0001 | 0x0002);
    SwitchToThisWindow(h, false);
    SetForegroundWindow(h);
    Thread.Sleep(450);
    return "ok";
  }
  public static void Unpin(IntPtr h) {
    // Remove the temporary always-on-top flag used to force QQ above other windows.
    SetWindowPos(h, (IntPtr)(-2), 0, 0, 0, 0, 0x0001 | 0x0002);
  }
  public static string RectStr(IntPtr h) { RECT r; GetWindowRect(h, out r); return r.L + "," + r.T + "," + (r.R - r.L) + "," + (r.B - r.T); }
  public static void Click(int x, int y) {
    SetCursorPos(x, y); Thread.Sleep(160);
    mouse_event(2, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(80); mouse_event(4, 0, 0, 0, UIntPtr.Zero);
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

function Get-OcrLines([string]$imgPath) {
  $out = @()
  if (-not $ocrAvailable) { return $out }
  try {
    $file = Await-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync($imgPath)) ([Windows.Storage.StorageFile])
    $stream = Await-Op ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $decoder = Await-Op ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Await-Op ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $result = Await-Op ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    foreach ($line in $result.Lines) { $norm = ($line.Text -replace '\s', ''); if ($norm.Length -gt 0) { $out += $norm } }
    try { $stream.Dispose() } catch { }
  } catch { }
  return $out
}

function Save-QqShot([int]$left, [int]$top, [int]$w, [int]$h, [string]$path) {
  $bmp = New-Object System.Drawing.Bitmap($w, $h)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($left, $top, 0, 0, (New-Object System.Drawing.Size($w, $h)))
  $g.Dispose()
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}

$allFiles = @(Get-Content -LiteralPath $ListFile -Encoding UTF8 | Where-Object { $_.Trim().Length -gt 0 })
$requested = $allFiles.Count
$added = 0
$capacityLimited = $false
$capacityAllowed = 0
$capacityMessage = ''
$err = ''
$ocrAvailableFlag = $ocrAvailable
$hwnd = [IntPtr]::Zero

if ($requested -eq 0) {
  $err = 'EMPTY_LIST'
} else {
  try {
    $hwnd = [SfQqAuto]::FindQq()
    if ($hwnd -eq [IntPtr]::Zero) { throw 'NO_QQ_WINDOW' }
    [SfQqAuto]::Focus($hwnd) | Out-Null
    $parts = ([SfQqAuto]::RectStr($hwnd)).Split(',')
    $L = [int]$parts[0]; $T = [int]$parts[1]; $W = [int]$parts[2]; $H = [int]$parts[3]
    $smileyX = $L + 338
    $smileyY = $T + $H - 187
    $heartX = $L + 451
    $heartY = $T + $H - 227
    $plusX = $L + 357
    $plusY = $T + $H - 485

    # Open emoji panel -> favorites tab (收藏) -> "+" tile -> QQ native image picker.
    # If QQ is sitting on the message list with no chat selected (right pane shows only the QQ logo),
    # the toolbar doesn't exist; click the first conversation once and retry.
    $opened = $false
    $dlg = [IntPtr]::Zero
    for ($openTry = 0; $openTry -lt 2 -and -not $opened; $openTry++) {
      if ($openTry -eq 1) {
        [SfQqAuto]::Click($L + 150, $T + 120)
        Start-Sleep -Milliseconds 1500
      }
      [SfQqAuto]::Click($smileyX, $smileyY)
      Start-Sleep -Milliseconds 800
      [SfQqAuto]::Click($heartX, $heartY)
      Start-Sleep -Milliseconds 550
      [SfQqAuto]::Click($plusX, $plusY)
      for ($i = 0; $i -lt 18; $i++) {
        Start-Sleep -Milliseconds 220
        $dlg = [SfQqAuto]::FindPicker()
        if ($dlg -ne [IntPtr]::Zero) { $opened = $true; break }
      }
      if (-not $opened) {
        [SfQqAuto]::Key(0x1B)
        Start-Sleep -Milliseconds 300
      }
    }
    if (-not $opened) { throw 'NO_DIALOG' }
    Start-Sleep -Milliseconds 300

    $attempt = @($allFiles)
    $retryUsed = $false
    $firstPass = $true
    while ($true) {
      if (-not $firstPass) {
        # Retry pass (quota prompt was dismissed): reopen the picker via "+".
        [SfQqAuto]::Click($plusX, $plusY)
        $dlg = [IntPtr]::Zero
        for ($i = 0; $i -lt 18; $i++) {
          Start-Sleep -Milliseconds 220
          $dlg = [SfQqAuto]::FindPicker()
          if ($dlg -ne [IntPtr]::Zero) { break }
        }
        if ($dlg -eq [IntPtr]::Zero) { throw 'NO_DIALOG' }
        Start-Sleep -Milliseconds 300
      }
      $firstPass = $false

      $quoted = (@($attempt | ForEach-Object { '"' + $_ + '"' }) -join ' ')
      [System.Windows.Forms.Clipboard]::SetText($quoted)
      Start-Sleep -Milliseconds 220
      [SfQqAuto]::KeyCombo(0x11, 0x56)
      Start-Sleep -Milliseconds 320
      [SfQqAuto]::Key(0x0D)

      $closed = $false
      for ($i = 0; $i -lt 55; $i++) {
        Start-Sleep -Milliseconds 300
        $still = [SfQqAuto]::FindPicker()
        if ($still -eq [IntPtr]::Zero) { $closed = $true; break }
      }
      if (-not $closed) {
        [SfQqAuto]::Key(0x1B)
        Start-Sleep -Milliseconds 400
        throw 'DIALOG_NOT_CLOSED'
      }
      Start-Sleep -Milliseconds 900

      # Bring QQ back to front in case OCR/capture needs it and capture the window
      [SfQqAuto]::Focus($hwnd) | Out-Null
      Start-Sleep -Milliseconds 250
      Save-QqShot $L $T $W $H $ShotPath
      Start-Sleep -Milliseconds 200
      $lines = @(Get-OcrLines $ShotPath)
      $capLine = ''
      foreach ($ln in $lines) {
        if ($ln -match '空间不足' -or $ln -match '收藏.{0,4}不足' -or $ln -match '清理后' -or $ln -match '数量已达上限' -or $ln -match '表情.{0,6}上限' -or $ln -match '上限.{0,10}SVIP' -or $ln -match '提升至\d+') { $capLine = $ln; break }
      }
      if ($capLine -ne '') {
        $capacityLimited = $true
        $capacityMessage = (($lines | Where-Object { $_ -match '收藏|空间|张|SVIP|上传|选择|上限' }) -join ' ')
        $m = [regex]::Match($capLine, '至(\d+)张以内')
        if (-not $m.Success) {
          foreach ($ln in $lines) {
            $m2 = [regex]::Match($ln, '(\d+)张以内')
            if ($m2.Success) { $m = $m2; break }
          }
        }
        if ($m.Success) { $capacityAllowed = [int]$m.Groups[1].Value }

        # Dismiss the quota prompt by clicking "取消" (center of QQ window + offset)
        $cancelX = $L + [int]($W / 2) + 102
        $cancelY = $T + [int]($H / 2) + 53
        [SfQqAuto]::Click($cancelX, $cancelY)
        Start-Sleep -Milliseconds 800

        if (-not $retryUsed -and $capacityAllowed -gt 0 -and $capacityAllowed -lt $attempt.Count) {
          $retryUsed = $true
          $attempt = @($attempt | Select-Object -First $capacityAllowed)
          continue
        }
        # Make sure the quota prompt is gone before returning (Esc also closes the emoji panel).
        [SfQqAuto]::Key(0x1B)
        Start-Sleep -Milliseconds 400
        break
      } else {
        # No quota prompt after the picker closed: QQ accepted the whole batch.
        $added = $attempt.Count
        break
      }
    }
  } catch {
    $err = $_.Exception.Message
  } finally {
    if ($hwnd -ne [IntPtr]::Zero) { try { [SfQqAuto]::Unpin($hwnd) } catch { } }
  }
}

$outObj = [pscustomobject]@{
  ok = ($err -eq '' -and $added -gt 0)
  added = $added
  requested = $requested
  capacityLimited = $capacityLimited
  capacityAllowed = $capacityAllowed
  capacityMessage = $capacityMessage
  ocr = $ocrAvailableFlag
  error = $err
}
Write-Output ($outObj | ConvertTo-Json -Compress)
`;

function errorMessageFor(code: string): string {
  switch (code) {
    case 'NO_QQ_WINDOW': return '没有找到运行中的 QQ，请先打开并登录 QQ';
    case 'NO_DIALOG': return '未能自动打开 QQ 的收藏表情导入窗口：已尝试自动打开第一个聊天仍未成功，请确认 QQ 窗口能正常点击（必要时先重启 QQ），且没有其他弹窗遮挡后重试';
    case 'DIALOG_NOT_CLOSED': return 'QQ 文件选择框没有自动关闭，请手动检查 QQ 窗口后重试';
    case 'EMPTY_LIST': return '没有可添加的表情文件';
    default: return code || '自动添加到 QQ 收藏失败';
  }
}

export function runQqAutoFavorite(files: string[]): Promise<QqAutoFavoriteResult> {
  const requested = files.length;
  if (requested === 0) {
    return Promise.resolve({ ok: false, added: 0, requested: 0, capacityLimited: false, capacityAllowed: 0, error: '没有可添加的表情文件' });
  }
  if (process.platform !== 'win32') {
    return Promise.resolve({ ok: false, added: 0, requested, capacityLimited: false, capacityAllowed: 0, error: '仅支持 Windows 版 QQ' });
  }
  return new Promise((resolvePromise) => {
    const dir = join(tmpdir(), `StickerForge-qq-auto-${Date.now()}`);
    const listFile = join(dir, 'files.txt');
    const shotPath = join(dir, 'qq-shot.png');
    const scriptPath = join(dir, 'qq-auto.ps1');
    const cleanup = () => { try { rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ } };
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(listFile, files.join('\r\n'), 'utf8');
      writeFileSync(scriptPath, '\uFEFF' + AUTO_FAVORITE_SCRIPT, 'utf8');
    } catch (err: any) {
      cleanup();
      resolvePromise({ ok: false, added: 0, requested, capacityLimited: false, capacityAllowed: 0, error: err?.message || '无法创建临时脚本' });
      return;
    }
    const psExe = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    execFile(
      psExe,
      ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-ListFile', listFile, '-ShotPath', shotPath],
      { timeout: 240000, windowsHide: true },
      (err, stdout, stderr) => {
        const outText = String(stdout || '').trim();
        let parsed: any = null;
        const lines = outText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        for (let i = lines.length - 1; i >= 0; i--) {
          if (lines[i].startsWith('{') && lines[i].endsWith('}')) {
            try { parsed = JSON.parse(lines[i]); break; } catch { /* keep looking */ }
          }
        }
        cleanup();
        if (!parsed) {
          const detail = String(stderr || err?.message || '').split('\n').find(l => l.trim())?.trim() || '';
          resolvePromise({
            ok: false, added: 0, requested, capacityLimited: false, capacityAllowed: 0,
            error: detail ? `自动操作 QQ 失败：${detail.slice(0, 160)}` : '自动操作 QQ 失败，请确认 QQ 已登录并打开聊天窗口',
          });
          return;
        }
        const added = Math.max(0, Number(parsed.added) || 0);
        const capacityLimited = !!parsed.capacityLimited;
        const capacityAllowed = Math.max(0, Number(parsed.capacityAllowed) || 0);
        const rawError = parsed.error ? String(parsed.error) : '';
        if (rawError) {
          resolvePromise({ ok: false, added, requested, capacityLimited, capacityAllowed, error: errorMessageFor(rawError) });
          return;
        }
        resolvePromise({ ok: added > 0, added, requested, capacityLimited, capacityAllowed });
      },
    );
  });
}
