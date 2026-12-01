/**
 * The service worker does two things and holds no state, so Chrome can stop
 * and restart it at will:
 *   - turns a keyboard command into a message for the call tabs;
 *   - hands image bytes to call tabs, which cannot read the media store.
 */
import { sendToCallTabs } from '../app/call-tabs';
import { parseMediaRequest, type MediaReply } from '../protocol/runtime';
import { getMedia } from '../storage/media-store';
import { commandToTabCommand } from '../protocol/commands';

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(String(reader.result));
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('could not read image'));
    };
    reader.readAsDataURL(blob);
  });
}

async function readImage(id: string): Promise<MediaReply> {
  const media = await getMedia(id);
  return media === null ? null : { dataUrl: await toDataUrl(media.image) };
}

chrome.commands.onCommand.addListener((name) => {
  const command = commandToTabCommand(name);
  if (command !== null) void sendToCallTabs(command);
});

chrome.runtime.onMessage.addListener((raw: unknown, sender, sendResponse) => {
  const request = parseMediaRequest(raw);
  if (request === null || sender.id !== chrome.runtime.id) return false;
  readImage(request.id).then(sendResponse, (error: unknown) => {
    console.warn('[MemeCam] could not read image', request.id, error);
    sendResponse(null);
  });
  // Keeps the channel open for the asynchronous reply.
  return true;
});
