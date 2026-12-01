/**
 * Talking to the tabs where a call may be running.
 *
 * The only place that knows which sites MemeCam works on, besides the
 * manifest's `content_scripts` and `host_permissions`. Supporting another
 * site means adding its pattern in those three places; nothing else is tied
 * to Google Meet.
 */
import { parseTabReply, type TabCommand, type TabReply } from '../protocol/runtime';

export const CALL_URL_PATTERNS: readonly string[] = ['https://meet.google.com/*'];

export interface CallTabReply {
  readonly tabId: number;
  /** `false` when the tab has no content script, i.e. it was open before the extension loaded. */
  readonly reachable: boolean;
  readonly status: TabReply;
}

export async function sendToCallTabs(command: TabCommand): Promise<readonly CallTabReply[]> {
  const tabs = await chrome.tabs.query({ url: [...CALL_URL_PATTERNS] });
  return Promise.all(
    tabs.flatMap((tab) => {
      const tabId = tab.id;
      if (tabId === undefined) return [];
      return [
        chrome.tabs.sendMessage<TabCommand, unknown>(tabId, command).then(
          (reply): CallTabReply => ({ tabId, reachable: true, status: parseTabReply(reply) }),
          (): CallTabReply => ({ tabId, reachable: false, status: null }),
        ),
      ];
    }),
  );
}
