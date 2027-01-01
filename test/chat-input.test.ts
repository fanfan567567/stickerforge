import { describe, expect, it } from 'vitest';
import { buildChatPasteScript, CHAT_PROCESS_NAMES } from '../src/main/utils/chat-input';

describe('chat-input batch send helper', () => {
  it('maps each chat platform to its real Windows process names', () => {
    expect(CHAT_PROCESS_NAMES.qq).toContain('QQ');
    expect(CHAT_PROCESS_NAMES.wechat).toEqual(expect.arrayContaining(['Weixin', 'WeChat']));
  });

  it('builds a script that checks the foreground process before sending keys', () => {
    const script = buildChatPasteScript(CHAT_PROCESS_NAMES.qq, true, 1400);
    expect(script).toContain('GetForegroundWindow');
    expect(script).toContain("'QQ'");
    expect(script).toContain('NOT_FOREGROUND:');
    expect(script).toContain('keybd_event(0x11');
    expect(script).toContain('keybd_event(0x56');
    expect(script).toContain('keybd_event(0x0D');
    expect(script).toContain('$true');
    expect(script).toContain('1400');
  });

  it('supports paste-only mode without pressing Enter', () => {
    const script = buildChatPasteScript(CHAT_PROCESS_NAMES.wechat, false);
    expect(script).toContain("'Weixin','WeChat'");
    expect(script).toContain('$false');
  });
});
