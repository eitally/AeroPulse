import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { WorkspaceErrorBoundary } from './components/WorkspaceErrorBoundary';
import { installVitePreloadErrorRecovery } from './utils/lazyWithRetry';
import { hydrateSavedTextScale } from './utils/textScale';
import './index.css';

installVitePreloadErrorRecovery();
hydrateSavedTextScale();

createRoot(document.getElementById('root')!).render(
  <WorkspaceErrorBoundary fallbackTitle="Reload MeetReady Workspace">
    <App />
  </WorkspaceErrorBoundary>
);
