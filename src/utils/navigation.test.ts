import { describe, expect, it } from 'vitest';
import { parseTabFromHash, tabToHash } from './navigation';

describe('hash tab navigation', () => {
  it('parses valid 5-tab hashes, maps legacy #jurnal to transaksi, and falls back to beranda', () => {
    expect(parseTabFromHash('#beranda')).toBe('beranda');
    expect(parseTabFromHash('#transaksi')).toBe('transaksi');
    expect(parseTabFromHash('#jurnal')).toBe('transaksi');
    expect(parseTabFromHash('#/Jurnal')).toBe('transaksi');
    expect(parseTabFromHash('#target')).toBe('target');
    expect(parseTabFromHash('#dompet')).toBe('dompet');
    expect(parseTabFromHash('#analisa')).toBe('analisa');
    expect(parseTabFromHash('#/Analisa')).toBe('analisa');
    expect(parseTabFromHash('')).toBe('beranda');
    expect(parseTabFromHash('#unknown')).toBe('beranda');
  });

  it('formats tab ids to URL hashes', () => {
    expect(tabToHash('beranda')).toBe('#beranda');
    expect(tabToHash('transaksi')).toBe('#transaksi');
    expect(tabToHash('analisa')).toBe('#analisa');
  });
});
