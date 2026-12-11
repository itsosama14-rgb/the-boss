import test from 'node:test';
import assert from 'node:assert/strict';
import { getSectionIconClasses, SECTION_ICON_COLORS } from './iconColors';
import { NAV_ITEMS } from './i18n';

test('Every navigation section has a unique non-empty iOS liquid-glass icon color', () => {
  const hexes = new Set<string>();

  for (const item of NAV_ITEMS) {
    const theme = SECTION_ICON_COLORS[item.id];
    assert.ok(theme, `Missing icon theme for section ${item.id}`);
    assert.ok(theme.hex.startsWith('#'), `Invalid hex for ${item.id}`);
    assert.ok(theme.iconText.length > 0, `Empty iconText for ${item.id}`);
    assert.ok(theme.glassTint.length > 0, `Empty glassTint for ${item.id}`);
    assert.ok(!hexes.has(theme.hex), `Duplicate icon color ${theme.hex} on ${item.id}`);
    hexes.add(theme.hex);

    const inactive = getSectionIconClasses(item.id, false);
    const active = getSectionIconClasses(item.id, true);
    assert.ok(inactive.includes('ios-glass-icon'));
    assert.ok(active.includes('ios-glass-icon-active'));
  }

  assert.equal(hexes.size, NAV_ITEMS.length);
});
