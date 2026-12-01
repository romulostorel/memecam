import type { ReactElement } from 'react';
import { t } from '../i18n';

interface HeaderProps {
  readonly enabled: boolean;
  readonly onToggle: (enabled: boolean) => void;
}

export function Header({ enabled, onToggle }: HeaderProps): ReactElement {
  return (
    <header className="header">
      <img className="header__logo" src="icons/icon-48.png" alt="" width={24} height={24} />
      <h1 className="header__name">{t('extensionName')}</h1>
      <label className="switch">
        <span className="switch__label">{t('enableToggle')}</span>
        <input
          type="checkbox"
          role="switch"
          checked={enabled}
          onChange={(event) => {
            onToggle(event.target.checked);
          }}
        />
        <span className="switch__track" aria-hidden="true" />
      </label>
    </header>
  );
}
