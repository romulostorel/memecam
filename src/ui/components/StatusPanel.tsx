import type { ReactElement } from 'react';
import { t } from '../i18n';
import type { StatusView } from '../presenters';

interface StatusPanelProps {
  /** `null` while the call tabs have not answered yet. */
  readonly view: StatusView | null;
  readonly canRestore: boolean;
  readonly restoreKey: string | null;
  readonly onRestore: () => void;
}

export function StatusPanel({
  view,
  canRestore,
  restoreKey,
  onRestore,
}: StatusPanelProps): ReactElement {
  return (
    <section className="status" data-tone={view?.tone ?? 'idle'} data-testid="status">
      <span className="status__light" aria-hidden="true" />
      <div className="status__text" role="status">
        {view !== null && (
          <>
            <strong>{t(view.title, ...view.titleValues)}</strong>
            <span>{t(view.hint)}</span>
          </>
        )}
      </div>
      <button
        type="button"
        className="button status__restore"
        disabled={!canRestore}
        onClick={onRestore}
      >
        {t('restoreButton')}
        {restoreKey !== null && <kbd>{restoreKey}</kbd>}
      </button>
    </section>
  );
}
