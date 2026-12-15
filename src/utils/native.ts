import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { TabId } from './navigation';

export interface ExportTextFileOptions {
  filename: string;
  content: string;
  mimeType: string;
  shareTitle?: string;
  dialogTitle?: string;
}

export type ExportTextFileResult =
  | { ok: true; method: 'native-share' | 'web-download'; canceled?: boolean }
  | { ok: false; error: string };

export interface NativeExportDeps {
  isNative: () => boolean;
  writeCacheFile: (filename: string, content: string) => Promise<string>;
  shareFile: (options: { title: string; dialogTitle: string; uri: string }) => Promise<void>;
  webDownload: (filename: string, content: string, mimeType: string) => void;
}

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function sanitizeExportFilename(filename: string): string {
  const leaf = filename.split(/[\\/]/).pop() ?? '';
  const cleaned = leaf.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '');
  return cleaned || 'wahyu-finansial-export.txt';
}

function downloadBlobInBrowser(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

const DEFAULT_EXPORT_DEPS: NativeExportDeps = {
  isNative: isNativeApp,
  async writeCacheFile(filename: string, content: string): Promise<string> {
    const result = await Filesystem.writeFile({
      path: filename,
      data: content,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    return result.uri;
  },
  async shareFile({ title, dialogTitle, uri }): Promise<void> {
    await Share.share({
      title,
      dialogTitle,
      files: [uri],
    });
  },
  webDownload: downloadBlobInBrowser,
};

export async function exportTextFile(
  options: ExportTextFileOptions,
  deps: NativeExportDeps = DEFAULT_EXPORT_DEPS,
): Promise<ExportTextFileResult> {
  const safeFilename = sanitizeExportFilename(options.filename);

  if (!deps.isNative()) {
    try {
      deps.webDownload(safeFilename, options.content, options.mimeType);
      return { ok: true, method: 'web-download' };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Gagal mengunduh file.',
      };
    }
  }

  try {
    const uri = await deps.writeCacheFile(safeFilename, options.content);
    await deps.shareFile({
      title: options.shareTitle ?? safeFilename,
      dialogTitle: options.dialogTitle ?? 'Simpan atau Bagikan File',
      uri,
    });
    return { ok: true, method: 'native-share' };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err ?? '');
    if (/cancel/i.test(message)) {
      return { ok: true, method: 'native-share', canceled: true };
    }
    return {
      ok: false,
      error: message || 'Gagal membagikan file di perangkat Android.',
    };
  }
}

export type AndroidBackAction =
  | { action: 'close-modal' }
  | { action: 'navigate-tab'; tab: TabId; nextHistory: TabId[] }
  | { action: 'exit-app' };

export function resolveAndroidBackAction(state: {
  hasOpenModal: boolean;
  activeTab: TabId;
  tabHistory: readonly TabId[];
}): AndroidBackAction {
  if (state.hasOpenModal) {
    return { action: 'close-modal' };
  }

  const history = [...state.tabHistory];
  while (history.length > 0) {
    const prev = history.pop()!;
    if (prev !== state.activeTab) {
      return { action: 'navigate-tab', tab: prev, nextHistory: history };
    }
  }

  if (state.activeTab !== 'beranda') {
    return { action: 'navigate-tab', tab: 'beranda', nextHistory: [] };
  }

  return { action: 'exit-app' };
}

export function registerAndroidBackButton(onBack: () => void): () => void {
  if (!isNativeApp()) {
    return () => {};
  }

  let active = true;
  let listenerHandle: { remove: () => Promise<void> } | null = null;

  void CapacitorApp.addListener('backButton', () => {
    if (active) onBack();
  })
    .then((handle) => {
      if (!active) {
        void handle.remove();
      } else {
        listenerHandle = handle;
      }
    })
    .catch(() => {
      // Ignore if running outside native Android bridge
    });

  return () => {
    active = false;
    if (listenerHandle) {
      void listenerHandle.remove();
      listenerHandle = null;
    }
  };
}

export async function exitNativeApp(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await CapacitorApp.exitApp();
  } catch {
    // Ignore outside native runtime
  }
}
