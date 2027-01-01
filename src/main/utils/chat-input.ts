import { execFile } from 'child_process';
import { join } from 'path';

export type ChatPlatform = 'wechat' | 'qq';

export const CHAT_PROCESS_NAMES: Record<ChatPlatform, string[]> = {
  wechat: ['Weixin', 'WeChat'],
  qq: ['QQ'],
};

function psArray(values: string[]): string {
  return '@(' + values.map((v) => `'${v.replace(/'/g, "''")}'`).join(',') + ')';
}

/**
 * Builds a PowerShell 5.1 script that verifies the foreground window belongs to the target chat app
 * (so a stray Enter can never land in another application), then sends Ctrl+V, optionally waits for
 * the pasted image to be processed and presses Enter to send.
 */
export function buildChatPasteScript(allowedProcessNames: string[], autoSend: boolean, pasteSettleMs = 1400): string {
  const allowed = psArray(allowedProcessNames);
  return [
    'Add-Type @"',
    'using System;',
    'using System.Diagnostics;',
    'using System.Threading;',
    'using System.Runtime.InteropServices;',
    'public class SfChatKeys {',
    '  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
    '  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);',
    '  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);',
    '  public static string Send(string[] allowed, bool enter, int settleMs) {',
    '    IntPtr h = GetForegroundWindow();',
    '    uint pid = 0; GetWindowThreadProcessId(h, out pid);',
    '    string name = "";',
    '    try { name = Process.GetProcessById((int)pid).ProcessName; } catch {}',
    '    bool ok = false;',
    '    foreach (var a in allowed) { if (string.Equals(a, name, StringComparison.OrdinalIgnoreCase)) { ok = true; break; } }',
    '    if (!ok) return "NOT_FOREGROUND:" + name;',
    '    keybd_event(0x11, 0, 0, UIntPtr.Zero);',
    '    Thread.Sleep(30);',
    '    keybd_event(0x56, 0, 0, UIntPtr.Zero);',
    '    Thread.Sleep(45);',
    '    keybd_event(0x56, 0, 2, UIntPtr.Zero);',
    '    keybd_event(0x11, 0, 2, UIntPtr.Zero);',
    '    Thread.Sleep(settleMs);',
    '    if (enter) {',
    '      keybd_event(0x0D, 0, 0, UIntPtr.Zero);',
    '      Thread.Sleep(50);',
    '      keybd_event(0x0D, 0, 2, UIntPtr.Zero);',
    '      Thread.Sleep(850);',
    '    }',
    '    return "SENT";',
    '  }',
    '}',
    '"@',
    `$result = [SfChatKeys]::Send(${allowed}, ${autoSend ? '$true' : '$false'}, ${Math.max(200, Math.round(pasteSettleMs))})`,
    'Write-Output $result',
  ].join('\n');
}

export interface PasteToChatResult {
  ok: boolean;
  /** Foreground process name when the keystrokes were refused (not the target chat app). */
  foreground?: string;
}

/** Sends Ctrl+V (+ optional Enter) to the foreground window, only if it belongs to the chat app. */
export function pasteIntoChat(platform: ChatPlatform, autoSend: boolean, pasteSettleMs = 1400): Promise<PasteToChatResult> {
  return new Promise((resolvePromise) => {
    if (process.platform !== 'win32') { resolvePromise({ ok: false }); return; }
    const script = buildChatPasteScript(CHAT_PROCESS_NAMES[platform], autoSend, pasteSettleMs);
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    const psExe = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    try {
      execFile(
        psExe,
        ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
        { timeout: 15000, windowsHide: true },
        (err, stdout) => {
          const out = String(stdout || '').trim();
          if (out.includes('SENT')) { resolvePromise({ ok: true }); return; }
          const m = out.match(/NOT_FOREGROUND:([^\r\n]*)/);
          resolvePromise({ ok: false, foreground: m ? m[1].trim() : undefined });
        },
      );
    } catch {
      resolvePromise({ ok: false });
    }
  });
}
