import type { ReactElement } from 'react';
import { sendToCallTabs } from '../app/call-tabs';
import { deleteMeme } from '../app/delete-meme';
import { canShow, summarise } from '../app/overview';
import { assignSlot, renameMeme } from '../domain/library';
import type { Settings } from '../domain/settings';
import { RESTORE_COMMAND } from '../protocol/commands';
import { updateState } from '../storage/state-store';
import { AddImages } from './components/AddImages';
import { DurationPicker } from './components/DurationPicker';
import { Header } from './components/Header';
import { MemeGrid } from './components/MemeGrid';
import { StatusPanel } from './components/StatusPanel';
import { useCallTabs, usePersistedState, useShortcuts, useThumbnails } from './hooks';
import { t } from './i18n';
import { describeSlots, describeTransmission } from './presenters';

/** The popup is a soundboard; the full-tab page adds library management. */
export type Surface = 'popup' | 'page';

function changeSettings(patch: Partial<Settings>): void {
  void updateState((state) => ({ ...state, settings: { ...state.settings, ...patch } }));
}

/** Adding and editing happen on the full-tab page: a popup closes as soon as a file dialog takes focus. */
function openLibrary(): void {
  void chrome.runtime.openOptionsPage();
}

function openShortcutSettings(): void {
  void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
}

export function App({ surface }: { readonly surface: Surface }): ReactElement | null {
  const state = usePersistedState();
  const tabs = useCallTabs();
  const shortcuts = useShortcuts();
  const thumbnails = useThumbnails(state?.memes ?? []);

  if (state === null) return null;

  const { settings, memes } = state;
  const transmission = tabs === null ? null : summarise(settings.enabled, tabs);
  const manage = surface === 'page';

  return (
    <main className="app">
      <Header
        enabled={settings.enabled}
        onToggle={(enabled) => {
          changeSettings({ enabled });
        }}
      />

      <div className="controls">
        <StatusPanel
          view={
            transmission === null
              ? null
              : describeTransmission(transmission, memes, t('defaultMemeName'))
          }
          canRestore={transmission?.kind === 'meme'}
          restoreKey={shortcuts.get(RESTORE_COMMAND) ?? null}
          onRestore={() => {
            void sendToCallTabs({ type: 'memecam/restore' });
          }}
        />
        <DurationPicker
          value={settings.autoRestoreSeconds}
          onChange={(autoRestoreSeconds) => {
            changeSettings({ autoRestoreSeconds });
          }}
        />
      </div>

      <section className="library">
        <div className="library__heading">
          <h2>{t('libraryTitle')}</h2>
          <button type="button" className="link" onClick={openShortcutSettings}>
            {t('shortcutsButton')}
          </button>
        </div>

        {manage && <AddImages />}

        {memes.length === 0 ? (
          <div className="empty">
            <strong>{t('emptyLibrary')}</strong>
            <span>{t('emptyLibraryHint')}</span>
          </div>
        ) : (
          <MemeGrid
            memes={memes}
            thumbnails={thumbnails}
            shortcuts={shortcuts}
            slots={describeSlots(shortcuts)}
            onAirId={transmission?.kind === 'meme' ? transmission.memeId : null}
            canShow={transmission !== null && canShow(transmission)}
            editable={manage}
            onShow={(memeId) => {
              void sendToCallTabs({ type: 'memecam/show', memeId });
            }}
            onRename={(id, name) => {
              void updateState((current) => ({
                ...current,
                memes: renameMeme(current.memes, id, name),
              }));
            }}
            onAssignSlot={(id, slot) => {
              void updateState((current) => ({
                ...current,
                memes: assignSlot(current.memes, id, slot),
              }));
            }}
            onDelete={(id) => {
              void deleteMeme(id);
            }}
          />
        )}
      </section>

      {manage ? (
        <footer className="notes">
          <p>{t('mirrorNote')}</p>
          <p>{t('privacyNote')}</p>
        </footer>
      ) : (
        <footer className="actions">
          <button type="button" className="button button--primary" onClick={openLibrary}>
            {t('uploadButton')}
          </button>
          <button type="button" className="button" onClick={openLibrary}>
            {t('manageButton')}
          </button>
        </footer>
      )}
    </main>
  );
}
