import { execFile } from 'child_process';
import { existsSync } from 'fs';
import { join, extname } from 'path';

const CHAT_CHAT_IMAGE_EXTS = new Set(['.gif', '.png', '.jpg', '.jpeg', '.webp', '.bmp']);

function psQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/**
 * Builds the PowerShell script that puts a sticker file on the Windows clipboard in the same
 * multi-format way screen-recording tools do: CF_HDROP (file list) + CF_HTML pointing at the
 * local image file + Unicode path + raw image/gif bytes. QQ / WeChat paste this as an animated
 * image (nativeImage would only copy the first frame of a GIF).
 */
export function buildChatClipboardScript(filePath: string): string {
  const ext = extname(filePath).toLowerCase();
  const gifFormatLine = ext === '.gif'
    ? [
        "$gifBytes = [System.IO.File]::ReadAllBytes($file)",
        "$gifStream = New-Object System.IO.MemoryStream(,$gifBytes)",
        "$do.SetData('image/gif', $false, $gifStream)",
      ].join('\n')
    : '';
  return [
    'Add-Type -AssemblyName System.Windows.Forms',
    `$file = ${psQuote(filePath)}`,
    "if (-not (Test-Path -LiteralPath $file)) { Write-Output 'NO_FILE'; exit 0 }",
    '$do = New-Object System.Windows.Forms.DataObject',
    "$do.SetData('FileDrop', [string[]]@($file))",
    '$uri = ([System.Uri]$file).AbsoluteUri',
    "$frag = '<img src=\"' + $uri + '\" />'",
    "$htmlDoc = '<html><body><!--StartFragment-->' + $frag + '<!--EndFragment--></body></html>'",
    '$pre = "Version:0.9`r`nStartHTML:0000000000`r`nEndHTML:0000000000`r`nStartFragment:0000000000`r`nEndFragment:0000000000`r`n"',
    '$preBytes = [System.Text.Encoding]::UTF8.GetByteCount($pre)',
    '$docBytes = [System.Text.Encoding]::UTF8.GetByteCount($htmlDoc)',
    "$startMarker = '<!--StartFragment-->'",
    "$endMarker = '<!--EndFragment-->'",
    "$startPos = $htmlDoc.IndexOf($startMarker) + $startMarker.Length",
    "$endPos = $htmlDoc.IndexOf($endMarker)",
    '$startFragByte = $preBytes + [System.Text.Encoding]::UTF8.GetByteCount($htmlDoc.Substring(0, $startPos))',
    '$endFragByte = $preBytes + [System.Text.Encoding]::UTF8.GetByteCount($htmlDoc.Substring(0, $endPos))',
    '$header = "Version:0.9`r`nStartHTML:{0:D10}`r`nEndHTML:{1:D10}`r`nStartFragment:{2:D10}`r`nEndFragment:{3:D10}`r`n" -f $preBytes, ($preBytes + $docBytes), $startFragByte, $endFragByte',
    '$htmlFull = $header + $htmlDoc',
    '$htmlStream = New-Object System.IO.MemoryStream(,[System.Text.Encoding]::UTF8.GetBytes($htmlFull))',
    "$do.SetData('HTML Format', $false, $htmlStream)",
    "$do.SetData('UnicodeText', $uri)",
    gifFormatLine,
    '[System.Windows.Forms.Clipboard]::SetDataObject($do, $true)',
    "Write-Output 'COPIED'",
  ].filter(Boolean).join('\n');
}

/** Puts a sticker file on the Windows clipboard so chat apps can paste it (keeps GIF animation). */
export function copyStickerFileToChatClipboard(filePath: string): Promise<boolean> {
  return new Promise((resolvePromise) => {
    if (process.platform !== 'win32') { resolvePromise(false); return; }
    if (!existsSync(filePath) || !CHAT_CHAT_IMAGE_EXTS.has(extname(filePath).toLowerCase())) {
      resolvePromise(false);
      return;
    }
    const script = buildChatClipboardScript(filePath);
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    const psExe = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    try {
      execFile(
        psExe,
        ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
        { timeout: 8000, windowsHide: true },
        (err, stdout) => {
          if (err) { resolvePromise(false); return; }
          resolvePromise(String(stdout).includes('COPIED'));
        },
      );
    } catch {
      resolvePromise(false);
    }
  });
}

export { CHAT_CHAT_IMAGE_EXTS };
