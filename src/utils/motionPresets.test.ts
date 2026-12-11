import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDialogVariants,
  buildDrawerVariants,
  buildPageTransitionVariants,
  buildStaggerItemVariants,
  getNavigationDirection,
  interpolateCount,
  PAGE_TRANSITION_DURATION_S,
  SECTION_ORDER,
} from './motionPresets';
import { NAV_ITEMS } from './i18n';

test('Motion Presets: section order covers every navigation section and computes navigation direction', () => {
  for (const item of NAV_ITEMS) {
    assert.ok(SECTION_ORDER.includes(item.id), `Missing ${item.id} in SECTION_ORDER`);
  }
  assert.equal(getNavigationDirection('dashboard', 'pos'), 1);
  assert.equal(getNavigationDirection('settings', 'dashboard'), -1);
  assert.equal(getNavigationDirection('pos', 'pos'), 1);
});

test('Motion Presets: page transition is a quick fade-slide and respects RTL/LTR + reducedMotion', () => {
  assert.ok(PAGE_TRANSITION_DURATION_S >= 0.2 && PAGE_TRANSITION_DURATION_S <= 0.3);

  const rtlForward = buildPageTransitionVariants({ direction: 1, lang: 'ar', reducedMotion: false });
  const ltrForward = buildPageTransitionVariants({ direction: 1, lang: 'en', reducedMotion: false });
  assert.equal((rtlForward.initial as { x: number }).x < 0, true);
  assert.equal((ltrForward.initial as { x: number }).x > 0, true);
  assert.equal((rtlForward.initial as Record<string, unknown>).scale, undefined);
  assert.equal((rtlForward.animate as { opacity: number; x: number }).opacity, 1);
  assert.equal((rtlForward.animate as { x: number }).x, 0);

  const reduced = buildPageTransitionVariants({ direction: 1, lang: 'ar', reducedMotion: true });
  assert.equal('x' in (reduced.initial as Record<string, unknown>), false);

  const rtlDrawer = buildDrawerVariants('ar', false);
  const ltrDrawer = buildDrawerVariants('en', false);
  assert.equal((rtlDrawer.initial as { x: string }).x, '100%');
  assert.equal((ltrDrawer.initial as { x: string }).x, '-100%');

  const dialog = buildDialogVariants(false);
  assert.equal((dialog.animate as { scale: number }).scale, 1);

  const stagger = buildStaggerItemVariants(false);
  assert.equal((stagger.hidden as { opacity: number }).opacity, 0);
  assert.equal((stagger.visible as { opacity: number }).opacity, 1);
});

test('Motion Presets: interpolateCount smoothly eases KPI count-up values including negatives', () => {
  assert.equal(interpolateCount(0, 1000, 0), 0);
  assert.equal(interpolateCount(0, 1000, 1), 1000);
  const mid = interpolateCount(0, 1000, 0.5);
  assert.ok(mid > 500 && mid < 1000, 'ease-out should pass midpoint smoothly');
  assert.equal(interpolateCount(100, -250, 1), -250);
  assert.equal(interpolateCount(0, 50, -0.5), 0);
  assert.equal(interpolateCount(0, 50, 1.5), 50);
});
