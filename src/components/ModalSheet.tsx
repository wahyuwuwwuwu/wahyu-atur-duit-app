import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from './Icons';

interface ModalSheetProps {
  title: string;
  subtitle?: string;
  titleId: string;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}

export function ModalSheet({
  title,
  subtitle,
  titleId,
  closeLabel,
  onClose,
  children,
  footer,
}: ModalSheetProps) {
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const modal = (
    <div
      className="animate-backdrop-enter fixed inset-0 z-50 flex items-end justify-center bg-[#1C1917]/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
    >
      <div
        className="animate-sheet-enter flex max-h-[88dvh] w-full max-w-[464px] flex-col overflow-hidden rounded-t-3xl border border-[#F97316]/25 bg-white shadow-xl sm:rounded-2xl dark:border-stone-800 dark:bg-[#1F1B18]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Subtle Warm Soft Orange drag-handle pill on mobile */}
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-[#F97316]/35 dark:bg-[#FB923C]/40" />
        </div>

        {/* Sticky Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-stone-200/70 bg-gradient-to-r from-[#FFF7ED]/70 to-white px-5 pt-3 pb-3.5 sm:pt-4 dark:border-stone-800 dark:from-orange-950/25 dark:to-[#1F1B18]">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="flex items-center gap-2 truncate text-base font-semibold tracking-tight text-[#1C1917] dark:text-stone-100"
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#F97316] dark:bg-[#FB923C]" aria-hidden="true" />
              <span className="truncate">{title}</span>
            </h2>
            {subtitle && (
              <p className="mt-0.5 truncate pl-4 text-xs text-stone-500 dark:text-stone-400">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="shrink-0 rounded-xl p-1.5 text-stone-500 transition hover:bg-[#FFF7ED] hover:text-[#C2410C] active:scale-[0.96] dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-[#FB923C]"
          >
            <CloseIcon />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4">
          {children}
        </div>

        {/* Sticky Footer (optional) */}
        {footer && (
          <div className="shrink-0 border-t border-stone-200/70 bg-white/95 px-5 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] dark:border-stone-800 dark:bg-[#1F1B18]/95">
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document === 'undefined') {
    return modal;
  }
  return createPortal(modal, document.body);
}
