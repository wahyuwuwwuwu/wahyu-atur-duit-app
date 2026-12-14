import type { Category, UnexpectedCategory } from '../types';

export const ROUTINE_EXPENSE_CATEGORY_IDS = new Set<string>([
  'cat-operational',
  'cat-food',
]);

export const DEFAULT_CATEGORIES: readonly Category[] = [
  {
    id: 'cat-shopee',
    name: 'Narik Shopee',
    type: 'income',
    icon: 'bike',
    color: 'orange',
  },
  {
    id: 'cat-extra',
    name: 'Pendapatan Tambahan',
    type: 'income',
    icon: 'coins',
    color: 'emerald',
  },
  {
    id: 'cat-operational',
    name: 'Bensin / Operasional',
    type: 'expense',
    icon: 'fuel',
    color: 'amber',
  },
  {
    id: 'cat-food',
    name: 'Makan & Jajan',
    type: 'expense',
    icon: 'utensils',
    color: 'orange',
  },
  {
    id: 'cat-service',
    name: 'Servis / Ban Bocor',
    type: 'expense',
    icon: 'wrench',
    color: 'rose',
  },
  {
    id: 'cat-personal',
    name: 'Kebutuhan Pribadi',
    type: 'expense',
    icon: 'shopping-bag',
    color: 'violet',
  },
  {
    id: 'cat-family',
    name: 'Keluarga / Darurat',
    type: 'expense',
    icon: 'heart',
    color: 'teal',
  },
  {
    id: 'cat-bills',
    name: 'Tagihan / Admin',
    type: 'expense',
    icon: 'receipt',
    color: 'sky',
  },
  {
    id: 'cat-other',
    name: 'Lainnya',
    type: 'expense',
    icon: 'tag',
    color: 'stone',
  },
];

export const LEGACY_UNEXPECTED_TO_CATEGORY_ID: Record<UnexpectedCategory, string> = {
  'Servis / Ban Bocor': 'cat-service',
  'Kebutuhan Pribadi': 'cat-personal',
  'Makan / Jajan Ekstra': 'cat-food',
  'Keluarga / Darurat': 'cat-family',
  'Tagihan / Admin': 'cat-bills',
  Lainnya: 'cat-other',
};

export function cloneDefaultCategories(): Category[] {
  return DEFAULT_CATEGORIES.map((category) => ({ ...category }));
}
