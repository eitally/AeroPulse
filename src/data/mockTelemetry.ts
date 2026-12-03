import {
  AnnualMileageGoal,
  CoachChatMessage,
  PowerPaceCurvePoint,
} from '../types';

const CURRENT_YEAR = new Date().getFullYear();

export const INITIAL_ANNUAL_MILEAGE_GOALS: AnnualMileageGoal[] = [
  {
    sportCategory: 'Running',
    year: CURRENT_YEAR,
    targetDistanceMeters: 0,
  },
  {
    sportCategory: 'Cycling',
    year: CURRENT_YEAR,
    targetDistanceMeters: 0,
  },
  {
    sportCategory: 'Swimming',
    year: CURRENT_YEAR,
    targetDistanceMeters: 0,
  },
];

export const INITIAL_POWER_PACE_CURVES: PowerPaceCurvePoint[] = [];

export const INITIAL_CHAT_MESSAGES: CoachChatMessage[] = [
  {
    id: 'msg-welcome',
    role: 'assistant',
    content:
      'Welcome to **MeetReady AI Coach**. Ask about today’s workout, readiness, pace targets, or a multi-day training block — I’ll ground every answer in your synced watch & `.FIT` / `.GPX` telemetry and give you 1-click calendar sessions.',
    timestamp: 'Ready',
    citedMetrics: [],
  },
];
