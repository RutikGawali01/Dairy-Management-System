import React from 'react';
import { useTranslation } from '../store';

export const PAGE_SIZE_OPTIONS = [5, 10, 20, 50] as const;

export function getResponsivePageSize(desktopSize = 10, mobileSize = 5): number {
  if (typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches) {
    return mobileSize;
  }
  return desktopSize;
}

export function paginateItems<T>(items: T[], page: number, pageSize: number): T[] {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return items.slice(start, start + pageSize);
}

interface PaginationControlsProps {
  page: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange?: (nextSize: number) => void;
  itemLabel?: string;
}

export const PaginationControls: React.FC<PaginationControlsProps> = ({
  page,
  totalItems,
  pageSize,
  onPageChange,
  onPageSizeChange,
  itemLabel = 'records',
}) => {
  const { t } = useTranslation();
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startItem = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endItem = Math.min(totalItems, safePage * pageSize);

  if (totalItems === 0) return null;

  return (
    <div className="px-4 py-3 border-t border-gray-200 bg-gray-50/70 flex flex-wrap items-center justify-between gap-3 text-xs text-gray-600">
      <div className="flex items-center gap-3">
        <span>
          {t('common', 'showing')} <strong>{startItem}</strong>–<strong>{endItem}</strong> {t('common', 'of')}{' '}
          <strong>{totalItems}</strong> {itemLabel}
        </span>
        {onPageSizeChange && (
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            aria-label={`Rows per page for ${itemLabel}`}
            className="min-h-[40px] sm:min-h-[34px] px-2.5 py-1.5 border border-gray-300 rounded-md bg-white text-xs font-medium text-gray-700"
          >
            {[...PAGE_SIZE_OPTIONS].map((size) => (
              <option key={size} value={size}>
                {size} / {t('common', 'perPage')}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="flex items-center gap-2">
        <span className="text-gray-600 mr-1">
          {t('common', 'page')} <strong>{safePage}</strong> {t('common', 'of')} <strong>{totalPages}</strong>
        </span>
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          className="min-h-[40px] sm:min-h-[34px] px-3.5 py-1.5 border border-gray-300 rounded-lg bg-white text-gray-700 font-semibold hover:bg-gray-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition"
        >
          {t('common', 'previous')}
        </button>
        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          className="min-h-[40px] sm:min-h-[34px] px-3.5 py-1.5 border border-gray-300 rounded-lg bg-white text-gray-700 font-semibold hover:bg-gray-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition"
        >
          {t('common', 'next')}
        </button>
      </div>
    </div>
  );
};
