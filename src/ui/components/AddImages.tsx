import { useRef, useState, type ReactElement } from 'react';
import { importMeme, UnreadableImageError } from '../../app/import-meme';
import { t } from '../i18n';

/** Drop target and file picker for adding images to the library. */
export function AddImages(): ReactElement {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [unreadable, setUnreadable] = useState<readonly string[]>([]);

  const add = async (files: readonly File[]): Promise<void> => {
    if (files.length === 0) return;
    setBusy(true);
    const failed: string[] = [];
    // One at a time, so the memes are listed, and take slots, in the order chosen.
    for (const file of files) {
      try {
        await importMeme(file, t('defaultMemeName'));
      } catch (error) {
        if (!(error instanceof UnreadableImageError)) throw error;
        failed.push(file.name);
      }
    }
    setUnreadable(failed);
    setBusy(false);
  };

  return (
    <div
      className="dropzone"
      data-dragging={dragging}
      aria-busy={busy}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => {
        setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        void add([...event.dataTransfer.files]);
      }}
    >
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        data-testid="file-input"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          // Cleared so that choosing the same file again fires a change.
          event.target.value = '';
          void add(files);
        }}
      />
      <p>
        {t('dropHint')}{' '}
        <button type="button" className="link" onClick={() => input.current?.click()}>
          {t('chooseFiles')}
        </button>
      </p>
      {/* Shown where images are added, before any is: the store requires the
          disclosure and the consenting action in the extension itself, not
          only in the listing or the policy (User Data FAQ, entry 10). */}
      <p className="dropzone__note">{t('importDisclosure')}</p>
      {unreadable.length > 0 && (
        <ul className="dropzone__errors" role="alert">
          {unreadable.map((name) => (
            <li key={name}>{t('importFailed', name)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
