import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initSafeAreaBridge } from './utils/safeAreaBridge';
import { initWebApkUpdater } from './utils/webApkUpdater';

initSafeAreaBridge();
initWebApkUpdater();

createRoot(document.getElementById('root')!).render(<App />);

const splashEl = document.getElementById('esmart-splash');
if (splashEl) {
  window.requestAnimationFrame(() => {
    splashEl.classList.add('is-hidden');
    window.setTimeout(() => splashEl.remove(), 320);
  });
}
