export const TAB_IDS = ['beranda', 'transaksi', 'target', 'dompet', 'analisa'] as const;

export type TabId = (typeof TAB_IDS)[number];

const TAB_SET = new Set<string>(TAB_IDS);

export function parseTabFromHash(hash: string): TabId {
  const cleaned = hash.replace(/^#\/?/, '').trim().toLowerCase();
  // Preserve compatibility with v1 #jurnal bookmarks
  if (cleaned === 'jurnal') return 'transaksi';
  return TAB_SET.has(cleaned) ? (cleaned as TabId) : 'beranda';
}

export function tabToHash(tab: TabId): string {
  return `#${tab}`;
}
