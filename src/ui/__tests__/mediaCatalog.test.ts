import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_LOGO_PRESETS,
  DEFAULT_ICON_ID_BY_COLOR,
  ICON_GROUPS,
  parseCategoryIconKey,
  resolveAccountPresetIcon,
  resolveLucideIcon,
} from '../data/iconCatalog.js';
import {
  computeCircularFitDrawRect,
  isRasterAccountLogo,
  isSafeAccountLogo,
} from '../utils/imageCompress.js';

describe('imageCompress safety validation', () => {
  it('accepts valid presets and bounded webp/jpeg/png data URLs', () => {
    expect(isSafeAccountLogo('preset:bank')).toBe(true);
    expect(isSafeAccountLogo('preset:card')).toBe(true);
    expect(isSafeAccountLogo('data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=')).toBe(true);
    expect(isSafeAccountLogo('data:image/jpeg;base64,/9j/4AAQSkZJRg==')).toBe(true);
    expect(isSafeAccountLogo('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(isRasterAccountLogo('data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=')).toBe(true);
    expect(isRasterAccountLogo('preset:bank')).toBe(false);
  });

  it('rejects SVG, javascript URLs, empty strings, and oversized payloads', () => {
    expect(isSafeAccountLogo(undefined)).toBe(false);
    expect(isSafeAccountLogo('')).toBe(false);
    expect(isSafeAccountLogo('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isSafeAccountLogo('javascript:alert(1)')).toBe(false);
    expect(isSafeAccountLogo('https://example.com/logo.png')).toBe(false);
    expect(isSafeAccountLogo(`data:image/png;base64,${'A'.repeat(33_000)}`)).toBe(false);
  });
  it('computes circular auto-crop cover rect for square and near-square photos', () => {
    expect(computeCircularFitDrawRect(512, 512, 96)).toEqual({
      mode: 'cover',
      sx: 0,
      sy: 0,
      sw: 512,
      sh: 512,
      dx: 0,
      dy: 0,
      dw: 96,
      dh: 96,
    });

    expect(computeCircularFitDrawRect(400, 300, 96)).toEqual({
      mode: 'cover',
      sx: 50,
      sy: 0,
      sw: 300,
      sh: 300,
      dx: 0,
      dy: 0,
      dw: 96,
      dh: 96,
    });
  });

  it('computes padded contain rect for wide and tall rectangular bank logos', () => {
    const wide = computeCircularFitDrawRect(400, 100, 96);
    expect(wide.mode).toBe('contain');
    expect(wide.sx).toBe(0);
    expect(wide.sy).toBe(0);
    expect(wide.sw).toBe(400);
    expect(wide.sh).toBe(100);
    expect(wide.dw).toBe(75);
    expect(wide.dh).toBe(19);
    expect(wide.dx).toBe(11);
    expect(wide.dy).toBe(39);

    const tall = computeCircularFitDrawRect(100, 400, 96);
    expect(tall.mode).toBe('contain');
    expect(tall.sx).toBe(0);
    expect(tall.sy).toBe(0);
    expect(tall.sw).toBe(100);
    expect(tall.sh).toBe(400);
    expect(tall.dw).toBe(19);
    expect(tall.dh).toBe(75);
    expect(tall.dx).toBe(39);
    expect(tall.dy).toBe(11);
  });
});

describe('iconCatalog integrity', () => {
  it('contains 8 non-empty groups with unique icon IDs and unique emojis', () => {
    expect(ICON_GROUPS).toHaveLength(8);
    const seenIcons = new Set<string>();
    const seenEmojis = new Set<string>();

    for (const group of ICON_GROUPS) {
      expect(group.icons.length).toBeGreaterThanOrEqual(8);
      expect(group.emojis.length).toBeGreaterThanOrEqual(8);
      for (const entry of group.icons) {
        expect(seenIcons.has(entry.id)).toBe(false);
        seenIcons.add(entry.id);
      }
      for (const emoji of group.emojis) {
        expect(seenEmojis.has(emoji)).toBe(false);
        seenEmojis.add(emoji);
      }
    }

    expect(seenIcons.size).toBe(80);
    expect(seenEmojis.size).toBe(88);
  });

  it('resolves all colorKey defaults and all 10 account presets', () => {
    for (const iconId of Object.values(DEFAULT_ICON_ID_BY_COLOR)) {
      expect(parseCategoryIconKey(`lucide:${iconId}`)).toEqual({ type: 'lucide', value: iconId });
      expect(resolveLucideIcon(iconId)).toBeDefined();
    }
    expect(parseCategoryIconKey('emoji:🐶')).toEqual({ type: 'emoji', value: '🐶' });
    expect(parseCategoryIconKey('lucide:does-not-exist')).toEqual({ type: 'default' });
    expect(parseCategoryIconKey(undefined)).toEqual({ type: 'default' });

    expect(ACCOUNT_LOGO_PRESETS).toHaveLength(10);
    const seenPresets = new Set<string>();
    for (const preset of ACCOUNT_LOGO_PRESETS) {
      expect(seenPresets.has(preset.key)).toBe(false);
      seenPresets.add(preset.key);
      expect(resolveAccountPresetIcon(preset.key)).not.toBeNull();
    }
    expect(resolveAccountPresetIcon('preset:unknown')).toBeNull();
  });
});
