import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  TEXT_SCALE_STORAGE_KEY,
  applyTextScaleToDocument,
  getSavedTextScale,
  hydrateSavedTextScale,
  setSavedTextScale,
} from '../src/utils/textScale.ts';

describe('MEE-27: Readability Scale, Large Trackside Mode & Mode-Button Hover Tooltips', () => {
  it('defines raised rem-based baseline tokens and scoped dense physiology analytics in index.css', () => {
    const css = fs.readFileSync(path.join(process.cwd(), 'src/index.css'), 'utf8');
    expect(css).toContain('--text-2xs: 0.75rem;');
    expect(css).toContain('--text-xs: 0.84375rem;');
    expect(css).toContain('--text-sm: 0.9375rem;');
    expect(css).toContain('html.ap-text-large');
    expect(css).toContain('font-size: 112.5%');
    expect(css).toContain('.ap-dense-telemetry');
    expect(css).toContain('font-size: max(1rem, 16px)');
  });

  it('persists and applies Standard vs Large (Trackside) text scale safely in SSR/browser', () => {
    // In Node test env without DOM, helpers stay safe and default to standard
    expect(TEXT_SCALE_STORAGE_KEY).toBe('meetready_text_scale');
    expect(getSavedTextScale()).toBe('standard');
    expect(() => applyTextScaleToDocument('large')).not.toThrow();
    expect(() => setSavedTextScale('standard')).not.toThrow();
    expect(hydrateSavedTextScale()).toBe('standard');
  });

  it('wires ActionTooltip with WCAG 1.4.13 semantics and hover explanations on mode-switching buttons', () => {
    const root = process.cwd();
    const tooltipSrc = fs.readFileSync(
      path.join(root, 'src/components/ui/ActionTooltip.tsx'),
      'utf8'
    );
    expect(tooltipSrc).toContain('role="tooltip"');
    expect(tooltipSrc).toContain('aria-describedby');
    expect(tooltipSrc).toContain("e.key === 'Escape'");
    expect(tooltipSrc).toContain('onMouseEnter={clearTimers}');

    const wavePanelsSrc = fs.readFileSync(
      path.join(root, 'src/components/stopwatch/TracksideEnvAndWavePanels.tsx'),
      'utf8'
    );
    expect(wavePanelsSrc).toContain('ActionTooltip');
    expect(wavePanelsSrc).toContain('Start every athlete simultaneously on one master gun');
    expect(wavePanelsSrc).toContain('Stagger each pace pod 10 seconds apart');
    expect(wavePanelsSrc).toContain('Start slower pods first based on target pace');

    const clipboardSrc = fs.readFileSync(
      path.join(root, 'src/components/CoachClipboardWorkoutBuilder.tsx'),
      'utf8'
    );
    expect(clipboardSrc).toContain('ActionTooltip');
    expect(clipboardSrc).toContain('Start every athlete simultaneously on one master gun');

    const hudSrc = fs.readFileSync(
      path.join(root, 'src/components/stopwatch/TracksideHudSetupControls.tsx'),
      'utf8'
    );
    expect(hudSrc).toContain('ActionTooltip');
    expect(hudSrc).toContain('rapid finish-chute tapper');
    expect(hudSrc).toContain('outer-lane distance');

    const fieldSheetSrc = fs.readFileSync(
      path.join(root, 'src/components/track/TracksideFieldEventsSheet.tsx'),
      'utf8'
    );
    expect(fieldSheetSrc).toContain('ActionTooltip');
    expect(fieldSheetSrc).toContain('feet and inches');
    expect(fieldSheetSrc).toContain('official competition attempts');

    const deskSrc = fs.readFileSync(
      path.join(root, 'src/components/coach/CoachDeskDrawer.tsx'),
      'utf8'
    );
    expect(deskSrc).toContain('text-scale-large-btn');
    expect(deskSrc).toContain('text-scale-standard-btn');
  });
});
