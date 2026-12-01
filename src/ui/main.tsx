import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App, type Surface } from './App';
import { t } from './i18n';
import './styles.css';

// popup.html and library.html share this entry and differ only in this attribute.
const surface: Surface = document.documentElement.dataset.surface === 'page' ? 'page' : 'popup';
const container = document.getElementById('root');

document.documentElement.lang = chrome.i18n.getUILanguage();
document.title =
  surface === 'page' ? `${t('libraryTitle')} · ${t('extensionName')}` : t('extensionName');

if (container !== null) {
  createRoot(container).render(
    <StrictMode>
      <App surface={surface} />
    </StrictMode>,
  );
}
