import React from 'react';
import type { DistanceUnit, UnifiedActivity } from '../../types';
import { CohortClustersExplorer } from './CohortClustersExplorer';
import { VirtualizedCareerLedger } from './VirtualizedCareerLedger';

export interface RetrospectiveCohortsAndLedgerViewProps {
  activities: UnifiedActivity[];
  distanceUnit: DistanceUnit;
  onSelectActivity?: (activity: UnifiedActivity) => void;
  onCompareActivities?: (primary: UnifiedActivity, compareActivityId: string) => void;
}

export const RetrospectiveCohortsAndLedgerView: React.FC<RetrospectiveCohortsAndLedgerViewProps> = ({
  activities,
  distanceUnit,
  onSelectActivity,
  onCompareActivities,
}) => {
  return (
    <div data-testid="retrospective-cohorts-and-ledger" className="space-y-2">
      <CohortClustersExplorer
        activities={activities}
        distanceUnit={distanceUnit}
        onSelectActivity={(id) => {
          const found = activities.find((a) => a.id === id);
          if (found) onSelectActivity?.(found);
        }}
      />
      <VirtualizedCareerLedger
        activities={activities}
        distanceUnit={distanceUnit}
        onSelectActivity={onSelectActivity}
        onCompareActivities={onCompareActivities}
      />
    </div>
  );
};
