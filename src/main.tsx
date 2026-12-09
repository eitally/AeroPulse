import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { WorkspaceErrorBoundary } from './components/WorkspaceErrorBoundary';
import {
  installVitePreloadErrorRecovery,
  stripChunkReloadQueryParam,
} from './utils/lazyWithRetry';
import { hydrateSavedTextScale } from './utils/textScale';
import { applyTeamSchoolTheme } from './utils/teamThemeEngine';
import './index.css';

stripChunkReloadQueryParam();
installVitePreloadErrorRecovery();
hydrateSavedTextScale();
applyTeamSchoolTheme(null);

createRoot(document.getElementById('root')!).render(
  <WorkspaceErrorBoundary fallbackTitle="Reload MeetReady Workspace">
    <App />
  </WorkspaceErrorBoundary>
);
