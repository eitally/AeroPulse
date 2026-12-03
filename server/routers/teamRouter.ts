import express from 'express';
import { emailOtpRouter, resetEmailOtpRateLimitsForTesting } from './team/emailOtpRouter.ts';
import { timingRouter, resetTimingDelegationRateLimitsForTesting } from './team/timingRouter.ts';
import { rosterAndLifecycleRouter } from './team/rosterAndLifecycleRouter.ts';
import { programAndFamilyRouter } from './team/programAndFamilyRouter.ts';
import { governanceAndSafetyRouter } from './team/governanceAndSafetyRouter.ts';
import { workoutsAndOpsRouter } from './team/workoutsAndOpsRouter.ts';
import { messagingAndPushRouter } from './team/messagingAndPushRouter.ts';

export const teamRouter = express.Router();

export { resetEmailOtpRateLimitsForTesting, resetTimingDelegationRateLimitsForTesting };

teamRouter.use(emailOtpRouter);
teamRouter.use(timingRouter);
teamRouter.use(rosterAndLifecycleRouter);
teamRouter.use(programAndFamilyRouter);
teamRouter.use(governanceAndSafetyRouter);
teamRouter.use(workoutsAndOpsRouter);
teamRouter.use(messagingAndPushRouter);
