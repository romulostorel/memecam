import { useState, type ReactElement } from 'react';
import { isSlot, normaliseName, type Library, type Meme, type Slot } from '../../domain/library';
import { t } from '../i18n';
import { describeSlot, type SlotView } from '../presenters';

export interface MemeActions {
  readonly onShow: (id: string) => void;
  readonly onRename: (id: string, name: string) => void;
  readonly onAssignSlot: (id: string, slot: Slot | null) => void;
  readonly onDelete: (id: string) => void;
}

interface MemeGridProps extends MemeActions {
  readonly memes: Library;
  readonly thumbnails: ReadonlyMap<string, string>;
  readonly shortcuts: ReadonlyMap<string, string>;
  readonly slots: readonly SlotView[];
  readonly onAirId: string | null;
  readonly canShow: boolean;
  /** Adds the name, shortcut and delete controls under each meme. */
  readonly editable: boolean;
}

function slotOptionLabel({ slot, key }: SlotView): string {
  return key === null ? t('slotOptionNoKey', slot) : t('slotOption', slot, key);
}

interface EditorProps extends Omit<MemeActions, 'onShow'> {
  readonly meme: Meme;
  readonly slots: readonly SlotView[];
}

function MemeEditor({ meme, slots, onRename, onAssignSlot, onDelete }: EditorProps): ReactElement {
  const [draft, setDraft] = useState(meme.name);
  const [confirming, setConfirming] = useState(false);

  const commit = (): void => {
    const name = normaliseName(draft);
    if (name !== '' && name !== meme.name) onRename(meme.id, name);
    else setDraft(meme.name);
  };

  return (
    <div className="editor">
      <input
        className="editor__name"
        aria-label={t('nameLabel')}
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
          if (event.key === 'Escape') setDraft(meme.name);
        }}
      />
      <div className="editor__row">
        <select
          className="editor__slot"
          aria-label={t('slotLabel')}
          value={meme.slot ?? ''}
          onChange={(event) => {
            const slot = Number(event.target.value);
            onAssignSlot(meme.id, isSlot(slot) ? slot : null);
          }}
        >
          <option value="">{t('slotNone')}</option>
          {slots.map((view) => (
            <option key={view.slot} value={view.slot}>
              {slotOptionLabel(view)}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="button button--quiet"
          data-danger={confirming}
          onClick={() => {
            if (confirming) onDelete(meme.id);
            else setConfirming(true);
          }}
          onBlur={() => {
            setConfirming(false);
          }}
        >
          {confirming ? t('deleteConfirm') : t('deleteButton')}
        </button>
      </div>
    </div>
  );
}

export function MemeGrid(props: MemeGridProps): ReactElement {
  const { memes, thumbnails, shortcuts, slots, onAirId, canShow, editable } = props;
  const { onShow, onRename, onAssignSlot, onDelete } = props;
  return (
    <ul className="grid" data-editable={editable}>
      {memes.map((meme) => {
        const onAir = meme.id === onAirId;
        const slot = meme.slot === null ? null : describeSlot(meme.slot, shortcuts);
        const thumbnail = thumbnails.get(meme.id);
        return (
          <li key={meme.id} className="meme" data-on-air={onAir}>
            <button
              type="button"
              className="meme__tile"
              aria-label={t('showMeme', meme.name)}
              aria-pressed={onAir}
              aria-disabled={!canShow}
              onClick={() => {
                if (canShow) onShow(meme.id);
              }}
            >
              {thumbnail !== undefined && <img src={thumbnail} alt="" draggable={false} />}
              {slot !== null && (
                <kbd
                  className="meme__key"
                  data-bound={slot.key !== null}
                  title={slotOptionLabel(slot)}
                >
                  {slot.key ?? slot.slot}
                </kbd>
              )}
              {onAir && <span className="meme__on-air">{t('onAir')}</span>}
            </button>
            {editable ? (
              // Remounted on rename so the draft follows a change made in another window.
              <MemeEditor
                key={meme.name}
                meme={meme}
                slots={slots}
                onRename={onRename}
                onAssignSlot={onAssignSlot}
                onDelete={onDelete}
              />
            ) : (
              <span className="meme__name">{meme.name}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
