import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './App';
import {
  createBleTransports,
  createSimulatorTransports,
  SHIFTER_PRESETS,
} from './ble';
import { BUILTIN_WORKOUTS, createTrainerController } from './engine';

const controller = createTrainerController({
  createBleTransports,
  createSimulatorTransports,
  defaultShifterPresets: SHIFTER_PRESETS,
});

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <App controller={controller} builtinWorkouts={BUILTIN_WORKOUTS} />
    </StrictMode>,
  );
}

if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .catch(() => {
        // Ignore registration failures in restricted environments
      });
  });
}
