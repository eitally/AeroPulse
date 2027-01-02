import fs from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const pkgJson = JSON.parse(
  fs.readFileSync(path.resolve(import.meta.dirname, 'package.json'), 'utf8')
) as { version?: string };
const APP_VERSION = String(pkgJson.version || '2.1.0');
const BUILD_TIMESTAMP = new Date().toISOString();

export default defineConfig(() => {
  return {
    define: {
      __APP_VERSION__: JSON.stringify(APP_VERSION),
      __BUILD_TIMESTAMP__: JSON.stringify(BUILD_TIMESTAMP),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'MeetReady — Track & Field & Cross Country',
          short_name: 'MeetReady',
          description:
            'Every mark. Every mile. Meet ready. Watchless 0.01s offline splits, field events sheet, auto-scaled pace pods, and U18 SafeSport guardrails for Track, Field & Cross Country.',
          theme_color: '#121413',
          background_color: '#121413',
          display: 'standalone',
          orientation: 'any',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          importScripts: ['/sw-push.js'],
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,ico,png,svg,woff,woff2,webmanifest}'],
          globIgnores: [
            '**/brand/**',
            '**/media/**',
            '**/docs/**',
            '**/legal/**',
            '**/for-athletic-directors.html',
            '**/assets/CoachMeetsAndPlanView-*',
            '**/assets/safeSportPatternWatchEngine-*',
            '**/assets/injuryHubEngine-*',
            '**/assets/supportDiagnostics-*',
            '**/assets/meetPlannerHelpers-*',
            '**/assets/vendor-leaflet-*',
            '**/assets/vendor-uplot-*',
            '**/assets/FitnessHealthView-*',
            '**/assets/TodayPhysiologyDeepDive-*',
            '**/assets/GoalsView-*',
            '**/assets/StravaAuthGate-*',
            '**/assets/BrandGuidePage-*',
            '**/assets/UserGuideModal-*',
            '**/assets/PageFieldGuideOverlay-*',
            '**/assets/CoachWorkspaceView-*',
            '**/assets/CoachDeskDrawer-*',
            '**/assets/CoachPracticeHome-*',
            '**/assets/CoachTrainingPlanView-*',
            '**/assets/ExpandToTrackWizardModal-*',
            '**/assets/CoachPracticeLivePanel-*',
            '**/assets/SchoolAthleteWorkspace-*',
            '**/assets/ParentFamilyWorkspace-*',
            '**/assets/FanMeetStopwatchPage-*',
            '**/assets/VisualWorkoutBuilder-*',
            '**/assets/CoachDelegateTimingModal-*',
            '**/assets/shareWorkoutEngine-*',
            '**/assets/workoutExportActions-*',
            '**/assets/CoachMeetOnlyCalendarRail-*',
            '**/assets/CoachMeetLogisticsPanel-*',
            '**/assets/CoachMeetReportView-*',
            '**/assets/CalendarView-*',
            '**/assets/AthleteTeamStatusAndNotesCard-*',
            '**/assets/CoachTeamHubView-*',
            '**/assets/TeamManagementPanel-*',
            '**/assets/CoachClipboardWorkoutBuilder-*',
            '**/assets/DataSourcesModal-*',
            '**/assets/AthleteProfileModal-*',
            '**/assets/OfficialRaceModal-*',
            '**/assets/AthleteRosterModal-*',
            '**/assets/AthleticNetTfrrsSyncModal-*',
            '**/assets/AthletePerformanceRadar-*',
            '**/assets/InteractiveRouteMap-*',
            '**/assets/UPlotPMCDashboard-*',
            '**/assets/UPlotStreamChart-*',
            '**/assets/ShareWorkoutPage-*',
            '**/assets/PublicTeamHubPage-*',
            '**/assets/PublicMeetCompanionPage-*',
            '**/assets/MerchStorePage-*',
            '**/assets/DelegatedFieldPassPage-*',
            '**/assets/lynxAndMeetScoringEngine-*',
            '**/assets/AICoachDrawer-*',
            '**/assets/ArchiveOnboardingWizard-*',
            '**/assets/ScholasticRelayAndTopTimesPanel-*',
            '**/assets/CoachDailyOpsPanel-*',
            '**/assets/CoachOnboardingWizard-*',
            '**/assets/FamilyMeetHubCard-*',
            '**/assets/TeamCalendarSubscribeButton-*',
            '**/assets/CoachingStaffPanel-*',
            '**/assets/TeamMessagingDrawer-*',
            '**/assets/athleticNetAndTfrrsEngine-*',
            '**/assets/durabilityEngine-*',
            '**/assets/sessionCheckInAndDigestEngine-*',
            '**/assets/activityProcessor.worker-*',
            '**/assets/ActivitiesView-*',
            '**/assets/QuickRunLoggerCard-*',
            '**/assets/teamQrHelper-*',
            '**/assets/vendor-zip-*',
            '**/assets/teamOnboardingEngine-*',
            '**/assets/trackProgressionAndKalmanEngine-*',
            '**/assets/archiveImporter-*',
            '**/assets/AthleticTrainerInjuryHub-*',
            '**/assets/TeamBillingAndPoModal-*',
            '**/assets/DistrictAdOverviewModal-*',
            '**/assets/CoachStarterCommandPalette-*',
            '**/assets/DesktopLiveDossierRail-*',
            '**/assets/StadiumStagingCanvas-*',
            '**/assets/BoardingRibbon-*',
            '**/assets/MeetPlannerStepOneRoster-*',
            '**/assets/MeetPlannerStepTwoHeats-*',
            '**/assets/MeetPlannerStepThreePublish-*',
            '**/assets/sampleDemoData-*',
            '**/assets/meetDayOpsEngine-*',
            '**/assets/DelegatedTimingPadPage-*',
            '**/assets/MeetDayTrackInstrument-*',
            '**/assets/CoachMeetDayConsole-*',
            '**/assets/timingDelegationApi-*',
            '**/assets/meetDayScheduleHelpers-*',
            '**/assets/useTeamEvents-*',
            '**/assets/MicroGraphics-*',
            '**/assets/chatOutbox-*',
            '**/assets/ChartInfoTooltip-*',
            '**/assets/qrCodeSvg-*',
            '**/assets/teamEventsApi-*',
            '**/assets/UnifiedWorkoutReviewStudio-*',
            '**/assets/ExpandedSplitMapDrawer-*',
            '**/assets/ProgressSummaryHub-*',
            '**/assets/SegmentEffortOverTimeChart-*',
            '**/assets/RetrospectiveTimeSpine-*',
            '**/assets/TrailingMomentumGhostChart-*',
            '**/assets/CareerWeeklyMosaic-*',
            '**/assets/HabitAutobiographyStrip-*',
            '**/assets/CareerPrDepthMatrix-*',
            '**/assets/MonographHallmarksDrawer-*',
            '**/assets/DualLensPaceProgressionPanel-*',
            '**/assets/HistoricalTrainingBandsChart-*',
            '**/assets/BiomechanicsAndGearTrendsPanel-*',
            '**/assets/NinetyDayPeakBlueprintDrawer-*',
            '**/assets/CohortClustersExplorer-*',
            '**/assets/VirtualizedCareerLedger-*',
            '**/assets/RetrospectiveCohortsAndLedgerView-*',
            '**/assets/MonographShareModal-*',
            '**/assets/PublicAthleteMonographPage-*',
            '**/assets/PublicTerritoryAndOvalGraphics-*',
            '**/assets/ShareStudioPublicLinkPanel-*',
            '**/assets/StreetExplorerView-*',
            '**/assets/TrainingPodsView-*',
            '**/assets/CraftBadgesView-*',
            '**/assets/BadgeDetailDossier-*',
            '**/assets/BadgeUnlockFireworksOverlay-*',
            '**/assets/CraftBadgeEmblem-*',
            '**/assets/SameRacePackPanel-*',
            '**/assets/WmaAndPeerStandingPanel-*',
            '**/assets/ShoeRotationPanel-*',
            '**/assets/TrackProgressionAndCalibrationPanel-*',
            '**/assets/ShoeSpikeClosetSection-*',
            '**/assets/craftBadgesEngine-*',
            '**/assets/wmaAgeGradingEngine-*',
            '**/assets/racePackEngine-*',
            '**/assets/shoeIntelligenceEngine-*',
            '**/assets/workoutRecipeCatalog-*',
            '**/assets/shareStudioCurator-*',
            '**/assets/shareStudioRouteWeb-*',
            '**/assets/shareStudioCanvasEngine-*',
            '**/assets/monographPosterSvgEngine-*',
            '**/assets/retrospectiveEngine-*',
            '**/assets/retrospectivePerformanceEngine-*',
            '**/assets/retrospectiveHighlightsEngine-*',
            '**/assets/retrospectiveCohortsEngine-*',
            '**/assets/SchoolCareerProgressionCard-*',
            '**/assets/SchoolAthleteMedalCaseCard-*',
            '**/assets/liveTimingUrl-*',
            '**/assets/CalendarWatchPushItems-*',
            '**/assets/themeTokens-*',
            '**/assets/raceTimingBadge-*',
            '**/assets/emergencyIceBinderHelper-*',
            '**/assets/TelemetryStudioWorkbench-*',
            '**/assets/ProfileSettingsPage-*',
            '**/assets/workoutReviewAndProgressEngine-*',
            '**/assets/eveningHabitEngine-*',
          ],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          navigateFallback: null,
          runtimeCaching: [
            {
              // Versioned 2.5D parallax scene/cutout assets under /media/p2/
              urlPattern: /^\/media\/p2\//i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'mr-parallax-media-v1',
                expiration: {
                  maxEntries: 24,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              // Network-First for SPA HTML navigations so fresh deploys never serve stale index.html -> 404 hashed chunks
              urlPattern: ({ request, url }) =>
                request.mode === 'navigate' &&
                !/^\/(?:api|auth|docs|legal|privacy|terms|subprocessors|procurement|support|for-athletic-directors|demo|ad|meet|clinic|flyer|sticker|tee|go)(?:\/|$)/i.test(
                  url.pathname
                ) &&
                !/^\/share\/?$/i.test(url.pathname),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'meetready-pages-network-first-v1',
                networkTimeoutSeconds: 3,
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              // Network-First for UI scripts, stylesheets, HTML documents, and Web Worker chunks
              // Never intercept /api/* or /auth/* in the Service Worker so OAuth callbacks & API calls go directly to the network
              urlPattern: ({ request, url }) =>
                !/^\/(api|auth)\//i.test(url.pathname) &&
                (request.destination === 'script' ||
                  request.destination === 'style' ||
                  request.destination === 'worker' ||
                  request.destination === 'document'),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'thresh-ui-assets-network-first-v3',
                networkTimeoutSeconds: 4,
                expiration: {
                  maxEntries: 120,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              // Cache-First for static icons and font files
              urlPattern: /\.(?:png|jpg|jpeg|svg|gif|webp|ico|woff|woff2|ttf)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'thresh-static-cache-first-v2',
                expiration: {
                  maxEntries: 100,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 15,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 15,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              // Stale-While-Revalidate for public GPS route map tiles
              urlPattern:
                /^https:\/\/(?:[abc]\.tile\.openstreetmap\.org|[abcd]\.basemaps\.cartocdn\.com)\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'thresh-map-tiles-swr',
                expiration: {
                  maxEntries: 250,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (
              id.includes('node_modules/react/') ||
              id.includes('node_modules/react-dom/') ||
              id.includes('node_modules/scheduler/')
            ) {
              return 'vendor-react';
            }
            if (id.includes('node_modules/leaflet')) {
              return 'vendor-leaflet';
            }
            if (id.includes('node_modules/uplot')) {
              return 'vendor-uplot';
            }
            if (id.includes('node_modules/dexie/')) {
              return 'vendor-dexie';
            }
            if (id.includes('node_modules/fflate')) {
              return 'vendor-zip';
            }
          },
        },
      },
    },
    server: {
      host: '0.0.0.0',
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    preview: {
      host: '0.0.0.0',
      port: 4173,
      allowedHosts: true as const,
    },
  };
});
