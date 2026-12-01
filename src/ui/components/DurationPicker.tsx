import type { ReactElement } from 'react';
import { AUTO_RESTORE_CHOICES, type AutoRestoreSeconds } from '../../domain/settings';
import { t } from '../i18n';

interface DurationPickerProps {
  readonly value: AutoRestoreSeconds;
  readonly onChange: (value: AutoRestoreSeconds) => void;
}

export function DurationPicker({ value, onChange }: DurationPickerProps): ReactElement {
  return (
    <fieldset className="duration">
      <legend>{t('autoRestoreLabel')}</legend>
      <div className="duration__choices">
        {AUTO_RESTORE_CHOICES.map((choice) => (
          <label key={String(choice)} className="duration__choice">
            <input
              type="radio"
              name="auto-restore"
              checked={choice === value}
              onChange={() => {
                onChange(choice);
              }}
            />
            <span>
              {choice === null ? t('autoRestoreManual') : t('autoRestoreSeconds', choice)}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
