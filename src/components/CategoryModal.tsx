import { useEffect, useState, type FormEvent } from 'react';
import {
  CATEGORY_COLOR_PRESETS,
  CATEGORY_ICON_KEYS,
  type Category,
  type CategoryColorPreset,
  type CategoryIconKey,
  type CategoryType,
} from '../types';
import type { CategoryInput } from '../utils/transactions';
import { CATEGORY_COLOR_STYLES, CategoryIcon, CloseIcon } from './Icons';

interface CategoryModalProps {
  initialType: CategoryType;
  editingCategory?: Category | null;
  onSave: (input: CategoryInput) => void;
  onClose: () => void;
}

export function CategoryModal({
  initialType,
  editingCategory,
  onSave,
  onClose,
}: CategoryModalProps) {
  const [name, setName] = useState(editingCategory?.name ?? '');
  const [type, setType] = useState<CategoryType>(editingCategory?.type ?? initialType);
  const [icon, setIcon] = useState<CategoryIconKey>(editingCategory?.icon ?? 'tag');
  const [color, setColor] = useState<CategoryColorPreset>(editingCategory?.color ?? 'orange');
  const [error, setError] = useState('');

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Nama kategori wajib diisi.');
      return;
    }
    onSave({
      id: editingCategory?.id,
      name: name.trim(),
      type,
      icon,
      color,
    });
    onClose();
  }

  const previewStyle = CATEGORY_COLOR_STYLES[color];

  return (
    <div
      className="animate-backdrop-enter fixed inset-0 z-50 flex items-end justify-center bg-[#1C1917]/50 p-3 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="category-modal-title"
      onClick={onClose}
    >
      <div
        className="animate-sheet-enter max-h-[90vh] w-full max-w-[456px] overflow-y-auto rounded-2xl border border-[#F3E8DE] bg-white p-5 shadow-xl dark:border-[#332B26] dark:bg-[#1F1B18]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 id="category-modal-title" className="text-base font-bold text-[#1C1917] dark:text-stone-100">
            {editingCategory ? 'Edit Kategori' : 'Tambah Kategori Custom'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal kategori"
            className="rounded-lg p-1.5 text-[#78716C] transition hover:bg-[#FFF7ED] active:scale-[0.98] dark:text-stone-400 dark:hover:bg-[#29231F]"
          >
            <CloseIcon />
          </button>
        </div>

        {/* Live Preview */}
        <div className="mt-3 flex items-center gap-2.5 rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] px-3 py-2.5 dark:border-[#332B26] dark:bg-[#161311]">
          <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${previewStyle.badge}`}>
            <CategoryIcon name={icon} className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-bold text-[#1C1917] dark:text-stone-100">
              {name.trim() || 'Nama Kategori'}
            </p>
            <p className="text-[11px] text-[#78716C] dark:text-stone-400">
              {type === 'income' ? 'Pemasukan' : 'Pengeluaran'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="cat-name" className="block text-xs font-semibold text-[#78716C] dark:text-stone-300">
              Nama Kategori
            </label>
            <input
              id="cat-name"
              type="text"
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
              placeholder="Mis. Parkir, Pulsa, Bonus Tip"
              className="mt-1 w-full rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] px-3 py-2.5 text-sm font-semibold text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-100 dark:focus:border-[#FB923C]"
            />
          </div>

          <div>
            <span className="block text-xs font-semibold text-[#78716C] dark:text-stone-300">
              Tipe Kategori
            </span>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {([
                { id: 'income', label: 'Pemasukan' },
                { id: 'expense', label: 'Pengeluaran' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setType(opt.id)}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold transition active:scale-[0.98] ${
                    type === opt.id
                      ? 'border-[#F97316] bg-[#F97316] text-white'
                      : 'border-[#F3E8DE] bg-[#FFFBF7] text-[#1C1917] hover:bg-[#FFF7ED] dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-[#78716C] dark:text-stone-300">
              Warna Preset
            </span>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {CATEGORY_COLOR_PRESETS.map((preset) => {
                const st = CATEGORY_COLOR_STYLES[preset];
                const active = color === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setColor(preset)}
                    aria-label={`Warna ${preset}`}
                    aria-pressed={active}
                    className={`flex h-8 w-8 items-center justify-center rounded-full border-2 transition active:scale-[0.95] ${
                      active
                        ? 'border-[#1C1917] scale-110 dark:border-white'
                        : 'border-transparent'
                    }`}
                  >
                    <span className={`h-6 w-6 rounded-full ${st.swatch}`} />
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-[#78716C] dark:text-stone-300">
              Pilih Ikon ({CATEGORY_ICON_KEYS.length})
            </span>
            <div className="mt-1.5 grid max-h-44 grid-cols-6 gap-1.5 overflow-y-auto rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] p-2 dark:border-[#332B26] dark:bg-[#161311]">
              {CATEGORY_ICON_KEYS.map((iconKey) => {
                const active = icon === iconKey;
                return (
                  <button
                    key={iconKey}
                    type="button"
                    onClick={() => setIcon(iconKey)}
                    aria-label={`Ikon ${iconKey}`}
                    aria-pressed={active}
                    className={`flex h-10 items-center justify-center rounded-xl border transition active:scale-[0.95] ${
                      active
                        ? 'border-[#F97316] bg-[#FFEDD5] text-[#C2410C] dark:border-[#FB923C] dark:bg-orange-950/60 dark:text-[#FB923C]'
                        : 'border-transparent bg-white text-[#78716C] hover:border-[#F3E8DE] hover:text-[#1C1917] dark:bg-[#1F1B18] dark:text-stone-300'
                    }`}
                  >
                    <CategoryIcon name={iconKey} className="h-4.5 w-4.5" />
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <p className="text-xs font-semibold text-red-600 dark:text-red-400">{error}</p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-xs font-semibold text-[#78716C] transition hover:bg-[#FFF7ED] active:scale-[0.98] dark:text-stone-300 dark:hover:bg-[#29231F]"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#F97316] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#EA580C] active:scale-[0.98]"
            >
              {editingCategory ? 'Simpan Perubahan' : 'Simpan Kategori'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
