import { useEffect, useRef, useState } from 'react';
import type {
  AppState,
  BleConnectOptions,
  ITrainerController,
  Language,
  TransportMode,
  WorkoutDefinition,
} from './types';
import { t } from './i18n';
import { TopBar } from './ui/TopBar';
import { TelemetryHud } from './ui/TelemetryHud';
import { ControlDeck } from './ui/ControlDeck';
import { TelemetryChart } from './ui/TelemetryChart';
import { SettingsModal, type SettingsTab } from './ui/SettingsModal';
import { GarminGuideModal } from './ui/GarminGuideModal';
import { ExportModal } from './ui/ExportModal';
import { isEditableElement } from './ui/utils';

export interface AppProps {
  controller?: ITrainerController;
  builtinWorkouts?: WorkoutDefinition[];
  initialLang?: Language;
}

type ActiveModal =
  | null
  | { type: 'settings'; tab: SettingsTab }
  | { type: 'garmin' }
  | { type: 'export' };

export function App({
  controller,
  builtinWorkouts = [],
  initialLang = 'zh-CN',
}: AppProps) {
  const [lang, setLang] = useState<Language>(initialLang);
  const [state, setState] = useState<AppState | null>(() =>
    controller ? controller.getState() : null,
  );
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const stateRef = useRef<AppState | null>(state);
  stateRef.current = state;

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    if (!controller) {
      setState(null);
      return;
    }
    setState(controller.getState());
    return controller.subscribe((next) => {
      setState(next);
    });
  }, [controller]);

  // Global keyboard shortcuts (inactive while typing in inputs/textareas)
  useEffect(() => {
    if (!controller) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeModal !== null) {
        if (
          activeModal.type === 'settings' &&
          stateRef.current?.learnTargetAction !== null
        ) {
          controller.cancelLearnShifterAction();
        }
        setActiveModal(null);
        return;
      }

      if (activeModal !== null || isEditableElement(e.target)) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }

      const current = stateRef.current;
      if (!current) return;

      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
        e.preventDefault();
        if (current.mode === 'ERG') {
          controller.adjustTargetWatts(current.riderConfig.ergStepWatts);
        } else {
          controller.shiftUp();
        }
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
        e.preventDefault();
        if (current.mode === 'ERG') {
          controller.adjustTargetWatts(-current.riderConfig.ergStepWatts);
        } else {
          controller.shiftDown();
        }
      } else if (e.key === 'e' || e.key === 'E') {
        e.preventDefault();
        controller.toggleErgMode();
      } else if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        const status = current.workoutState.status;
        if (status === 'running') {
          controller.pauseWorkout();
        } else if (status === 'paused') {
          controller.resumeWorkout();
        } else if (current.workoutState.workout) {
          controller.startWorkout();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [controller, activeModal]);

  if (!controller || !state) {
    return (
      <div className="vs-app">
        <main className="vs-main">
          <div className="vs-card">
            <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
              {t(lang, 'app.name')} —{' '}
              {lang === 'zh-CN'
                ? '正在初始化骑行台控制器…'
                : 'Initializing trainer controller…'}
            </p>
          </div>
        </main>
      </div>
    );
  }

  const runAsync = (promise: Promise<void>) => {
    setActionError(null);
    promise.catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg && !msg.toLowerCase().includes('cancelled')) {
        setActionError(msg);
      }
    });
  };

  const handleSwitchTransport = (mode: TransportMode) => {
    runAsync(controller.setTransportMode(mode));
  };

  const handleConnectTrainer = (options?: BleConnectOptions) => {
    runAsync(controller.connectTrainer(options));
  };

  const handleDisconnectTrainer = () => {
    runAsync(controller.disconnectTrainer());
  };

  const handleConnectShifter = (options?: BleConnectOptions) => {
    runAsync(controller.connectShifter(options));
  };

  const handleDisconnectShifter = () => {
    runAsync(controller.disconnectShifter());
  };

  const handleConnectHrm = (options?: BleConnectOptions) => {
    runAsync(controller.connectHrm(options));
  };

  const handleDisconnectHrm = () => {
    runAsync(controller.disconnectHrm());
  };

  const handleToggleRecording = () => {
    if (state.isRecording) {
      controller.pauseRecording();
    } else {
      controller.startRecording();
    }
  };

  return (
    <div className="vs-app">
      <TopBar
        state={state}
        lang={lang}
        onToggleLang={() => setLang((prev) => (prev === 'zh-CN' ? 'en' : 'zh-CN'))}
        onSwitchTransport={handleSwitchTransport}
        onConnectTrainer={handleConnectTrainer}
        onDisconnectTrainer={handleDisconnectTrainer}
        onConnectShifter={handleConnectShifter}
        onDisconnectShifter={handleDisconnectShifter}
        onConnectHrm={handleConnectHrm}
        onDisconnectHrm={handleDisconnectHrm}
        onToggleRecording={handleToggleRecording}
        onOpenExport={() => setActiveModal({ type: 'export' })}
        onOpenGarminGuide={() => setActiveModal({ type: 'garmin' })}
        onOpenSettings={(tab = 'rider') =>
          setActiveModal({ type: 'settings', tab })
        }
      />

      <main className="vs-main">
        {actionError && (
          <div className="vs-alert vs-alert-amber" role="alert">
            <div className="vs-alert-content">
              <div className="vs-alert-body">{actionError}</div>
            </div>
            <button
              type="button"
              className="vs-btn vs-btn-sm"
              onClick={() => setActionError(null)}
            >
              ✕
            </button>
          </div>
        )}

        <TelemetryHud
          state={state}
          lang={lang}
          onSwitchToRightOnly={() =>
            controller.setShifterPreset('click_v2_right_only')
          }
          onToggleErg={() => controller.toggleErgMode()}
          onSelectGear={(g) => controller.setGear(g)}
        />

        <div className="vs-workspace">
          <ControlDeck state={state} lang={lang} controller={controller} />
          <TelemetryChart
            state={state}
            lang={lang}
            controller={controller}
            builtinWorkouts={builtinWorkouts}
          />
        </div>
      </main>

      <footer className="vs-footer">
        <span>{t(lang, 'app.subtitle')}</span>
        <div
          className="vs-shortcuts"
          aria-label={lang === 'zh-CN' ? '键盘快捷键' : 'Keyboard shortcuts'}
        >
          <span className="vs-shortcut-item">
            <span className="vs-kbd">↑</span>
            <span className="vs-kbd">→</span>
            <span>
              {lang === 'zh-CN' ? '升档 / ERG +' : 'Shift Up / ERG +'}
            </span>
          </span>
          <span className="vs-shortcut-item">
            <span className="vs-kbd">↓</span>
            <span className="vs-kbd">←</span>
            <span>
              {lang === 'zh-CN' ? '降档 / ERG -' : 'Shift Down / ERG -'}
            </span>
          </span>
          <span className="vs-shortcut-item">
            <span className="vs-kbd">E</span>
            <span>{lang === 'zh-CN' ? '切换 ERG' : 'Toggle ERG'}</span>
          </span>
          <span className="vs-shortcut-item">
            <span className="vs-kbd">Space</span>
            <span>
              {lang === 'zh-CN' ? '开始/暂停课表' : 'Start/Pause Workout'}
            </span>
          </span>
        </div>
      </footer>

      <SettingsModal
        isOpen={activeModal?.type === 'settings'}
        initialTab={activeModal?.type === 'settings' ? activeModal.tab : 'rider'}
        state={state}
        lang={lang}
        controller={controller}
        onClose={() => setActiveModal(null)}
      />

      <GarminGuideModal
        isOpen={activeModal?.type === 'garmin'}
        lang={lang}
        onClose={() => setActiveModal(null)}
      />

      <ExportModal
        isOpen={activeModal?.type === 'export'}
        state={state}
        lang={lang}
        controller={controller}
        onClose={() => setActiveModal(null)}
      />
    </div>
  );
}

export default App;
