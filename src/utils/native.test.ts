import { describe, expect, it, vi } from 'vitest';
import {
  exportTextFile,
  resolveAndroidBackAction,
  sanitizeExportFilename,
  type NativeExportDeps,
} from './native';

describe('sanitizeExportFilename', () => {
  it('strips path traversal and unsafe characters while keeping valid names', () => {
    expect(sanitizeExportFilename('wahyu-finansial-2026-12-15.json')).toBe(
      'wahyu-finansial-2026-12-15.json',
    );
    expect(sanitizeExportFilename('../../evil/backup 1.csv')).toBe('backup_1.csv');
    expect(sanitizeExportFilename('...')).toBe('wahyu-finansial-export.txt');
  });
});

describe('exportTextFile (web vs Capacitor native)', () => {
  function makeDeps(overrides: Partial<NativeExportDeps> = {}): NativeExportDeps {
    return {
      isNative: () => false,
      writeCacheFile: vi.fn(async (name) => `file:///cache/${name}`),
      shareFile: vi.fn(async () => undefined),
      webDownload: vi.fn(),
      ...overrides,
    };
  }

  it('uses browser blob download when running on web/PWA', async () => {
    const deps = makeDeps({ isNative: () => false });
    const res = await exportTextFile(
      {
        filename: 'wahyu-finansial-2026-12-15.json',
        content: '{"ok":true}',
        mimeType: 'application/json;charset=utf-8',
      },
      deps,
    );

    expect(res).toEqual({ ok: true, method: 'web-download' });
    expect(deps.webDownload).toHaveBeenCalledWith(
      'wahyu-finansial-2026-12-15.json',
      '{"ok":true}',
      'application/json;charset=utf-8',
    );
    expect(deps.writeCacheFile).not.toHaveBeenCalled();
    expect(deps.shareFile).not.toHaveBeenCalled();
  });

  it('writes to Cache and opens Share sheet when running on Capacitor native', async () => {
    const deps = makeDeps({ isNative: () => true });
    const res = await exportTextFile(
      {
        filename: 'wahyu-finansial-transaksi-2026-12-15.csv',
        content: 'Tanggal,Nominal\n2026-12-15,50000',
        mimeType: 'text/csv;charset=utf-8',
        shareTitle: 'CSV Transaksi',
        dialogTitle: 'Bagikan CSV',
      },
      deps,
    );

    expect(res).toEqual({ ok: true, method: 'native-share' });
    expect(deps.writeCacheFile).toHaveBeenCalledWith(
      'wahyu-finansial-transaksi-2026-12-15.csv',
      'Tanggal,Nominal\n2026-12-15,50000',
    );
    expect(deps.shareFile).toHaveBeenCalledWith({
      title: 'CSV Transaksi',
      dialogTitle: 'Bagikan CSV',
      uri: 'file:///cache/wahyu-finansial-transaksi-2026-12-15.csv',
    });
    expect(deps.webDownload).not.toHaveBeenCalled();
  });

  it('treats native share cancellation gracefully and surfaces real filesystem errors', async () => {
    const canceledDeps = makeDeps({
      isNative: () => true,
      shareFile: vi.fn(async () => {
        throw new Error('Share canceled');
      }),
    });
    const canceledRes = await exportTextFile(
      { filename: 'backup.json', content: '{}', mimeType: 'application/json' },
      canceledDeps,
    );
    expect(canceledRes).toEqual({ ok: true, method: 'native-share', canceled: true });

    const errorDeps = makeDeps({
      isNative: () => true,
      writeCacheFile: vi.fn(async () => {
        throw new Error('Disk penuh');
      }),
    });
    const errorRes = await exportTextFile(
      { filename: 'backup.json', content: '{}', mimeType: 'application/json' },
      errorDeps,
    );
    expect(errorRes).toEqual({ ok: false, error: 'Disk penuh' });
  });
});

describe('resolveAndroidBackAction', () => {
  it('closes any open modal before changing tabs or exiting', () => {
    expect(
      resolveAndroidBackAction({
        hasOpenModal: true,
        activeTab: 'beranda',
        tabHistory: ['target'],
      }),
    ).toEqual({ action: 'close-modal' });
  });

  it('navigates back through tab history, then falls back to beranda, then exits', () => {
    expect(
      resolveAndroidBackAction({
        hasOpenModal: false,
        activeTab: 'analisa',
        tabHistory: ['beranda', 'dompet', 'analisa'],
      }),
    ).toEqual({ action: 'navigate-tab', tab: 'dompet', nextHistory: ['beranda'] });

    expect(
      resolveAndroidBackAction({
        hasOpenModal: false,
        activeTab: 'target',
        tabHistory: [],
      }),
    ).toEqual({ action: 'navigate-tab', tab: 'beranda', nextHistory: [] });

    expect(
      resolveAndroidBackAction({
        hasOpenModal: false,
        activeTab: 'beranda',
        tabHistory: [],
      }),
    ).toEqual({ action: 'exit-app' });
  });
});
