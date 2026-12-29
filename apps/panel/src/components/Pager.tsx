import { ChevronLeft, ChevronRight } from 'lucide-react';

const ICON = { size: 20, strokeWidth: 1.75 } as const;

export function Pager({
  page,
  pages,
  onPage,
}: {
  page: number;
  pages: number;
  onPage: (page: number) => void;
}) {
  if (pages <= 1) return null;
  return (
    <nav className="pager" aria-label="Strony">
      <button
        type="button"
        className="icon-btn"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
        aria-label="Poprzednia strona"
      >
        <ChevronLeft {...ICON} aria-hidden />
      </button>
      <span className="num">
        {page} / {pages}
      </span>
      <button
        type="button"
        className="icon-btn"
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
        aria-label="Następna strona"
      >
        <ChevronRight {...ICON} aria-hidden />
      </button>
    </nav>
  );
}
