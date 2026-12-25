import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { WorkspaceErrorBoundary } from './components/WorkspaceErrorBoundary';
import {
  installVitePreloadErrorRecovery,
  stripChunkReloadQueryParam,
} from './utils/lazyWithRetry';
import { installGlobalClientErrorListeners } from './utils/clientErrorReporter';
import { hydrateSavedTextScale } from './utils/textScale';
import { applyTeamSchoolTheme } from './utils/teamThemeEngine';
import { isNativeCapacitorApp } from './utils/nativeMobileBridge';
import { installNativeApiTransport } from './utils/nativeApiTransport';
import './index.css';

stripChunkReloadQueryParam();
installVitePreloadErrorRecovery();
installGlobalClientErrorListeners();
hydrateSavedTextScale();
applyTeamSchoolTheme(null);

function mountMeetReadyApp(): void {
  createRoot(document.getElementById('root')!).render(
    <WorkspaceErrorBoundary fallbackTitle="Reload MeetReady Workspace">
      <App />
    </WorkspaceErrorBoundary>
  );
}

if (isNativeCapacitorApp()) {
  void installNativeApiTransport()
    .catch(() => undefined)
    .finally(() => mountMeetReadyApp());
} else {
  mountMeetReadyApp();
}
