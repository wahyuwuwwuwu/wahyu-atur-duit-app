export const TAB_IDS = ['beranda', 'jurnal', 'target', 'dompet'] as const;

export type TabId = (typeof TAB_IDS)[number];

const TAB_SET = new Set<string>(TAB_IDS);

export function parseTabFromHash(hash: string): TabId {
  const cleaned = hash.replace(/^#\/?/, '').trim().toLowerCase();
  return TAB_SET.has(cleaned) ? (cleaned as TabId) : 'beranda';
}

export function tabToHash(tab: TabId): string {
  return `#${tab}`;
}
