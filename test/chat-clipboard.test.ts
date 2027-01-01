import { describe, it, expect } from 'vitest';
import { buildChatClipboardScript } from '../src/main/utils/chat-clipboard';

describe('chat clipboard helper', () => {
  it('builds a Windows script with file drop, HTML and GIF clipboard formats', () => {
    const script = buildChatClipboardScript("C:\\Users\\me\\a'b.gif");
    expect(script).toContain("SetData('FileDrop'");
    expect(script).toContain("SetData('HTML Format'");
    expect(script).toContain("SetData('image/gif'");
    expect(script).toContain("SetData('UnicodeText'");
    // single quotes in paths must be escaped for PowerShell single-quoted strings
    expect(script).toContain("C:\\Users\\me\\a''b.gif");
  });

  it('omits image/gif for non-gif files', () => {
    const script = buildChatClipboardScript('C:\\Users\\me\\a.png');
    expect(script).toContain("SetData('FileDrop'");
    expect(script).not.toContain("SetData('image/gif'");
  });
});
