import { describe, expect, it } from 'vitest';
import { parseTabFromHash, tabToHash } from './navigation';

describe('hash tab navigation', () => {
  it('parses valid tab hashes case-insensitively and falls back to beranda', () => {
    expect(parseTabFromHash('#beranda')).toBe('beranda');
    expect(parseTabFromHash('#jurnal')).toBe('jurnal');
    expect(parseTabFromHash('#target')).toBe('target');
    expect(parseTabFromHash('#dompet')).toBe('dompet');
    expect(parseTabFromHash('#/Target')).toBe('target');
    expect(parseTabFromHash('')).toBe('beranda');
    expect(parseTabFromHash('#unknown')).toBe('beranda');
  });

  it('formats tab ids to URL hashes', () => {
    expect(tabToHash('beranda')).toBe('#beranda');
    expect(tabToHash('dompet')).toBe('#dompet');
  });
});
