import { lazyWithRetry } from '../../utils/lazyWithRetry';
export type { MapTileStyle } from '../InteractiveRouteMap';

export const InteractiveRouteMap = lazyWithRetry(
  () => import('../InteractiveRouteMap').then((m) => ({ default: m.InteractiveRouteMap })),
  { chunkKey: 'InteractiveRouteMap', restoreTab: 'activities' }
);

export const UPlotStreamChart = lazyWithRetry(
  () => import('../charts/UPlotStreamChart').then((m) => ({ default: m.UPlotStreamChart })),
  { chunkKey: 'UPlotStreamChart', restoreTab: 'activities' }
);

export const TelemetryStudioWorkbench = lazyWithRetry(
  () =>
    import('./studio/TelemetryStudioWorkbench').then((m) => ({
      default: m.TelemetryStudioWorkbench,
    })),
  { chunkKey: 'TelemetryStudioWorkbench', restoreTab: 'activities' }
);
