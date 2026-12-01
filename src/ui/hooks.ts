import { useEffect, useRef, useState } from 'react';
import { sendToCallTabs, type CallTabReply } from '../app/call-tabs';
import type { Library } from '../domain/library';
import type { PersistedState } from '../domain/state';
import { parseStatusBroadcast } from '../protocol/runtime';
import { getAllMedia } from '../storage/media-store';
import { onStateChange, readState } from '../storage/state-store';

/** Settings and meme list, kept current across every open extension page. `null` while loading. */
export function usePersistedState(): PersistedState | null {
  const [state, setState] = useState<PersistedState | null>(null);
  useEffect(() => {
    let active = true;
    void readState().then((loaded) => {
      if (active) setState(loaded);
    });
    const unsubscribe = onStateChange(setState);
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);
  return state;
}

/** The status of every call tab, refreshed as tabs report changes. `null` until first asked. */
export function useCallTabs(): readonly CallTabReply[] | null {
  const [tabs, setTabs] = useState<readonly CallTabReply[] | null>(null);
  useEffect(() => {
    let active = true;
    const refresh = (): void => {
      void sendToCallTabs({ type: 'memecam/get-status' }).then((replies) => {
        if (active) setTabs(replies);
      });
    };
    const onMessage = (raw: unknown, sender: chrome.runtime.MessageSender): void => {
      const broadcast = parseStatusBroadcast(raw);
      const tabId = sender.tab?.id;
      if (broadcast === null || tabId === undefined) return;
      setTabs((current) => [
        ...(current ?? []).filter((tab) => tab.tabId !== tabId),
        { tabId, reachable: true, status: broadcast.status },
      ]);
    };
    refresh();
    chrome.runtime.onMessage.addListener(onMessage);
    chrome.tabs.onRemoved.addListener(refresh);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      chrome.runtime.onMessage.removeListener(onMessage);
      chrome.tabs.onRemoved.removeListener(refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  return tabs;
}

/** Keys currently bound to each keyboard command, as Chrome displays them. */
export function useShortcuts(): ReadonlyMap<string, string> {
  const [shortcuts, setShortcuts] = useState<ReadonlyMap<string, string>>(new Map());
  useEffect(() => {
    let active = true;
    const refresh = (): void => {
      void chrome.commands.getAll().then((commands) => {
        if (!active) return;
        setShortcuts(
          new Map(
            commands.flatMap((command) =>
              command.name !== undefined && command.shortcut
                ? [[command.name, command.shortcut]]
                : [],
            ),
          ),
        );
      });
    };
    refresh();
    // Keys are changed on a Chrome page; pick the change up when the user comes back.
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
    };
  }, []);
  return shortcuts;
}

/** Object URLs for the thumbnails of the given memes, by id. */
export function useThumbnails(memes: Library): ReadonlyMap<string, string> {
  const [urls, setUrls] = useState<ReadonlyMap<string, string>>(new Map());
  const owned = useRef(new Map<string, string>());
  const ids = memes.map((meme) => meme.id).join(',');

  useEffect(() => {
    let active = true;
    const wanted = new Set(ids === '' ? [] : ids.split(','));
    void getAllMedia().then((media) => {
      if (!active) return;
      // Incremental, so existing thumbnails do not flicker when one is added.
      for (const [id, url] of owned.current) {
        if (wanted.has(id)) continue;
        URL.revokeObjectURL(url);
        owned.current.delete(id);
      }
      for (const { id, thumbnail } of media) {
        if (wanted.has(id) && !owned.current.has(id)) {
          owned.current.set(id, URL.createObjectURL(thumbnail));
        }
      }
      setUrls(new Map(owned.current));
    });
    return () => {
      active = false;
    };
  }, [ids]);

  useEffect(() => {
    const created = owned.current;
    return () => {
      for (const url of created.values()) URL.revokeObjectURL(url);
      created.clear();
    };
  }, []);

  return urls;
}
