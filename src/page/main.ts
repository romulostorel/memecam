/**
 * Entry point of the MAIN world content script. Runs at document_start, before
 * any script of the page, so the getUserMedia patch is in place by the time
 * the page asks for the camera.
 */
import { parseToPage, toExtension, type ToExtension } from '../protocol/bridge';
import { createController } from './controller';
import { installGetUserMediaPatch } from './intercept';
import { installCloneLineage } from './lineage';
import { createMemeFrames } from './meme-frames';
import { installOutgoingPatch } from './outgoing';
import { installPreviewSwitcher } from './preview';
import { createVirtualTrack, isStandIn } from './virtual-track';

const INSTALLED = Symbol.for('memecam.page');

function isSupported(): boolean {
  return (
    typeof MediaStreamTrackProcessor === 'function' &&
    typeof MediaStreamTrackGenerator === 'function' &&
    typeof VideoFrame === 'function' &&
    typeof OffscreenCanvas === 'function' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function'
  );
}

function start(): void {
  const post = (message: ToExtension): void => {
    window.postMessage(toExtension(message), window.location.origin);
  };

  const supported = isSupported();
  const frames = createMemeFrames();
  // Set once the outgoing relays exist; until then there is no preview to adjust.
  let syncPreview: (active: boolean) => number = () => 0;
  const controller = createController({
    supported,
    frames,
    report: (status) => {
      post({ type: 'status', status });
    },
    syncPreview: (active) => syncPreview(active),
    now: () => performance.now(),
  });

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const message = parseToPage(event.data);
    if (message === null) return;
    switch (message.type) {
      case 'config':
        controller.configure(message.enabled);
        break;
      case 'load':
        frames.load(message.id, new Blob([message.bytes], { type: message.mimeType }));
        break;
      case 'evict':
        controller.evict(message.ids);
        break;
      case 'show':
        void controller.show(message.id, message.durationMs);
        break;
      case 'restore':
        controller.restore();
        break;
    }
  });

  if (supported) {
    installGetUserMediaPatch({
      shouldIntercept: () => controller.shouldIntercept(),
      wrap: (camera) => {
        const virtual = createVirtualTrack(camera, {
          replace: (frame) => controller.replace(frame, 'source'),
          onRelease: () => {
            controller.trackEnded();
          },
        });
        controller.trackStarted();
        return virtual;
      },
    });
    if (typeof RTCPeerConnection === 'function' && typeof RTCRtpSender === 'function') {
      const rootOf = installCloneLineage();
      const relays = installOutgoingPatch({
        isActive: () => controller.isActive(),
        isStandIn,
        replace: (frame) => controller.replace(frame, 'outgoing'),
      });
      const previews = installPreviewSwitcher({
        relayOf: (track) => relays.relayOf(track),
        rootOf,
        relayed: () => relays.relayed(),
        isRelay: (track) => relays.isRelay(track),
        isStandIn,
      });
      syncPreview = (active) => previews.sync(active);
    }
  } else {
    console.warn('[MemeCam] this browser cannot replace video; the camera is left untouched');
  }

  // Asks the content script for the configuration, whichever of the two loaded first.
  post({ type: 'ready' });
  post({ type: 'status', status: controller.status() });
}

const scope = window as unknown as Record<symbol, unknown>;
if (scope[INSTALLED] !== true) {
  scope[INSTALLED] = true;
  start();
}
