import { execFile } from 'child_process';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

export interface WechatAutoFavoriteResult {
  ok: boolean;
  added: number;
  requested: number;
  failed: number;
  capacityLimited: boolean;
  error?: string;
}

/**
 * WeChat 4.x (Windows) one-key favorite.
 *
 * WeChat PC has no "import local files into favorites" entry. Its own workflow is:
 *   send a GIF to the current chat → right-click that GIF → 添加到表情.
 * WeChat only offers 添加到表情 for messages it recognizes as stickers (GIF); a static PNG/JPG
 * gets the normal image menu (复制/编辑/收藏) instead. So the caller first converts every selected
 * sticker to GIF in a temp folder, then this script sends each GIF into the current chat, right-
 * clicks the newest message, OCR-locates the 添加到表情 context-menu item and clicks it.
 *
 * Requirements: WeChat is open and a chat is currently selected. The sent GIFs stay in the chat
 * history (we tell the user that). Coordinates are relative to the WeChat main window and were
 * verified on WeChat 4.x (Windows, 896×648 window).
 */
const WECHAT_AUTO_FAVORITE_SCRIPT = String.raw`
param([Parameter(Mandatory=$true)][string]$ListFile, [Parameter(Mandatory=$true)][string]$ShotPath)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
using System.Threading;
public class SfWxAuto {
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
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, UIntPtr e);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr e);
  static System.Collections.Generic.HashSet<uint> WxPids() {
    var pids = new System.Collections.Generic.HashSet<uint>();
    foreach (var n in new string[]{"Weixin","WeChat"})
      foreach (var p in System.Diagnostics.Process.GetProcessesByName(n)) pids.Add((uint)p.Id);
    return pids;
  }
  public static IntPtr FindWx() {
    var pids = WxPids();
    IntPtr best = IntPtr.Zero; long bestArea = 0;
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      uint p; GetWindowThreadProcessId(h, out p);
      if (!pids.Contains(p)) return true;
      var c = new StringBuilder(256); GetClassName(h, c, 256);
      string cls = c.ToString();
      if (!(cls.Contains("Qt") && cls.Contains("QWindowIcon"))) return true;
      var t = new StringBuilder(256); GetWindowText(h, t, 256);
      string title = t.ToString();
      if (!title.Contains("微信")) return true;
      RECT r; GetWindowRect(h, out r);
      long w = r.R - r.L, hh = r.B - r.T;
      if (w < 600 || hh < 400) return true;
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
    Thread.Sleep(350);
    return "ok";
  }
  public static void Unpin(IntPtr h) { SetWindowPos(h, (IntPtr)(-2), 0, 0, 0, 0, 0x0001 | 0x0002); }
  public static string RectStr(IntPtr h) { RECT r; GetWindowRect(h, out r); return r.L + "," + r.T + "," + (r.R - r.L) + "," + (r.B - r.T); }
  public static void Click(int x, int y) {
    SetCursorPos(x, y); Thread.Sleep(150);
    mouse_event(2, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(70); mouse_event(4, 0, 0, 0, UIntPtr.Zero);
  }
  public static void RightClick(int x, int y) {
    SetCursorPos(x, y); Thread.Sleep(150);
    mouse_event(8, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(70); mouse_event(16, 0, 0, 0, UIntPtr.Zero);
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

function Save-Shot([int]$left, [int]$top, [int]$w, [int]$h, [string]$path) {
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
$added = 0
$failed = 0
$capacityLimited = $false
$capacityAllowed = 0
$err = ''
$hwnd = [IntPtr]::Zero

if ($requested -eq 0) {
  $err = 'EMPTY_LIST'
} elseif (-not $ocrAvailable) {
  $err = 'NO_OCR'
} else {
  try {
    $hwnd = [SfWxAuto]::FindWx()
    if ($hwnd -eq [IntPtr]::Zero) { throw 'NO_WECHAT_WINDOW' }
    [SfWxAuto]::Focus($hwnd) | Out-Null
    $parts = ([SfWxAuto]::RectStr($hwnd)).Split(',')
    $L = [int]$parts[0]; $T = [int]$parts[1]; $W = [int]$parts[2]; $H = [int]$parts[3]
    # WeChat's right-click menu is a popup that can extend outside the main window; capture an
    # expanded screen area so the full 添加到表情 label is inside the screenshot for OCR.
    $vs = [System.Windows.Forms.SystemInformation]::VirtualScreen
    $capL = [Math]::Max($vs.Left, $L - 260)
    $capT = [Math]::Max($vs.Top, $T - 140)
    $capR = [Math]::Min($vs.Right, $L + $W + 360)
    $capB = [Math]::Min($vs.Bottom, $T + $H + 140)
    $capW = $capR - $capL; $capH = $capB - $capT
    $chatBottom = $H - 155
    $cands = @(
      @(($W - 130), ($chatBottom - 70)),
      @(($W - 130), ($chatBottom - 35)),
      @(($W - 170), ($chatBottom - 55)),
      @(($W - 90), ($chatBottom - 55)),
      @(($W - 130), ($chatBottom - 105))
    )
    foreach ($f in $files) {
      $done = $false
      try {
        Set-GifClipboard $f
        Start-Sleep -Milliseconds 220
        [SfWxAuto]::KeyCombo(0x11, 0x56)
        Start-Sleep -Milliseconds 1600
        [SfWxAuto]::Key(0x0D)
        Start-Sleep -Milliseconds 1800
        [SfWxAuto]::Focus($hwnd) | Out-Null
        Start-Sleep -Milliseconds 200
        foreach ($c in $cands) {
          $cx = [int]$c[0]; $cy = [int]$c[1]
          [SfWxAuto]::RightClick($L + $cx, $T + $cy)
          Start-Sleep -Milliseconds 550
          Save-Shot $capL $capT $capW $capH $ShotPath
          $items = @(Get-OcrItems $ShotPath)
          $hit = $null
          foreach ($it in $items) {
            if ($it.Text -match '添加到表' -or $it.Text -match '添加表情') { $hit = $it; break }
          }
          if ($null -ne $hit) {
            $tx = $capL + [int]($hit.X + $hit.W / 2.0)
            $ty = $capT + [int]($hit.Y + $hit.H / 2.0)
            [SfWxAuto]::Click($tx, $ty)
            Start-Sleep -Milliseconds 700
            Save-Shot $capL $capT $capW $capH $ShotPath
            $toast = @(Get-OcrItems $ShotPath)
            $capHit = $false
            $addedHit = $false
            foreach ($ti in $toast) {
              if ($ti.Text -match '上限' -or $ti.Text -match '已满') { $capHit = $true }
              if ($ti.Text -match '已添加' -or $ti.Text -match '添加成功' -or $ti.Text -match '已收藏') { $addedHit = $true }
            }
            if ($capHit) {
              $capacityLimited = $true
              $done = $true
              break
            }
            if ($addedHit) {
              $added++
              $done = $true
              break
            }
            # No confirmation toast (click may have missed the menu item): try the next candidate.
            [SfWxAuto]::Key(0x1B)
            Start-Sleep -Milliseconds 200
          } else {
            [SfWxAuto]::Key(0x1B)
            Start-Sleep -Milliseconds 180
          }
        }
      } catch { $done = $false }
      if (-not $done) { $failed++ }
      if ($capacityLimited) { break }
    }
  } catch {
    $err = $_.Exception.Message
  } finally {
    if ($hwnd -ne [IntPtr]::Zero) { try { [SfWxAuto]::Unpin($hwnd) } catch { } }
  }
}

$outObj = [pscustomobject]@{
  ok = ($err -eq '' -and $added -gt 0)
  added = $added
  requested = $requested
  failed = $failed
  capacityLimited = $capacityLimited
  capacityAllowed = $capacityAllowed
  ocr = $ocrAvailable
  error = $err
}
Write-Output ($outObj | ConvertTo-Json -Compress)
`;

function errorMessageFor(code: string): string {
  switch (code) {
    case 'NO_WECHAT_WINDOW': return '没有找到已登录的微信电脑版：请先打开微信并进入任意聊天窗口后重试';
    case 'NO_OCR': return '当前系统缺少 OCR 文字识别组件，无法自动识别微信右键菜单';
    case 'EMPTY_LIST': return '没有可添加的表情文件';
    default: return code || '自动添加到微信收藏失败';
  }
}

/** Sends each GIF into the current WeChat chat and uses WeChat's own 右键→添加到表情 for each one. */
export function runWechatAutoFavorite(gifFiles: string[]): Promise<WechatAutoFavoriteResult> {
  const requested = gifFiles.length;
  if (requested === 0) {
    return Promise.resolve({ ok: false, added: 0, requested: 0, failed: 0, capacityLimited: false, error: '没有可添加的表情文件' });
  }
  if (process.platform !== 'win32') {
    return Promise.resolve({ ok: false, added: 0, requested, failed: requested, capacityLimited: false, error: '仅支持 Windows 版微信' });
  }
  return new Promise((resolvePromise) => {
    const dir = join(tmpdir(), `StickerForge-wx-auto-${Date.now()}`);
    const listFile = join(dir, 'files.txt');
    const shotPath = join(dir, 'wx-shot.png');
    const scriptPath = join(dir, 'wx-auto.ps1');
    const cleanup = () => { try { rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ } };
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(listFile, '\uFEFF' + gifFiles.join('\r\n'), 'utf8');
      writeFileSync(scriptPath, '\uFEFF' + WECHAT_AUTO_FAVORITE_SCRIPT, 'utf8');
    } catch (err: any) {
      cleanup();
      resolvePromise({ ok: false, added: 0, requested, failed: requested, capacityLimited: false, error: err?.message || '无法创建临时脚本' });
      return;
    }
    const psExe = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    execFile(
      psExe,
      ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-ListFile', listFile, '-ShotPath', shotPath],
      { timeout: 360000, windowsHide: true },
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
            ok: false, added: 0, requested, failed: requested, capacityLimited: false,
            error: detail ? `自动操作微信失败：${detail.slice(0, 160)}` : '自动操作微信失败，请确认微信已登录并打开任意聊天窗口',
          });
          return;
        }
        const added = Math.max(0, Number(parsed.added) || 0);
        const failed = Math.max(0, Number(parsed.failed) || 0);
        const capacityLimited = !!parsed.capacityLimited;
        const rawError = parsed.error ? String(parsed.error) : '';
        if (rawError) {
          resolvePromise({ ok: false, added, requested, failed, capacityLimited, error: errorMessageFor(rawError) });
          return;
        }
        if (added === 0 && !capacityLimited) {
          resolvePromise({
            ok: false, added: 0, requested, failed, capacityLimited,
            error: '未能在微信当前聊天中添加表情：请先在微信打开任意聊天窗口（建议用「文件传输助手」），确认微信没有最小化或被遮挡后重试。若图片本来就在微信收藏里，微信不会重复添加。',
          });
          return;
        }
        resolvePromise({ ok: added > 0, added, requested, failed, capacityLimited });
      },
    );
  });
}
