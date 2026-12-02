import Link from "next/link";
import { pageNumbers } from "@/domain/line";
import { fmt } from "@/i18n/format";
import { cn } from "@/lib/cn";

/** Numbered pagination: previous, the page numbers, next. */
export function PageNumbers({
  page,
  pages,
  href,
  words,
}: {
  page: number;
  pages: number;
  href: (page: number) => string;
  words: { label: string; newer: string; older: string; page: string };
}) {
  if (pages <= 1) return null;
  const box = "inline-flex h-9 min-w-9 items-center justify-center rounded-control px-3 text-sm font-medium";
  const step = (to: number, text: string) =>
    to >= 1 && to <= pages ? (
      <Link href={href(to)} className={cn(box, "text-brand hover:bg-brand-soft")}>
        {text}
      </Link>
    ) : (
      <span aria-disabled="true" className={cn(box, "text-ink-3 opacity-50")}>
        {text}
      </span>
    );
  return (
    <nav aria-label={words.label} className="flex flex-wrap items-center justify-center gap-1">
      {step(page - 1, words.newer)}
      {pageNumbers(page, pages).map((n, i) =>
        n === null ? (
          <span key={`gap-${i}`} aria-hidden="true" className={cn(box, "text-ink-3")}>
            …
          </span>
        ) : (
          <Link
            key={n}
            href={href(n)}
            aria-label={fmt(words.page, { n })}
            aria-current={n === page ? "page" : undefined}
            className={cn(box, "tnum", n === page ? "bg-ink text-white" : "text-ink-2 hover:bg-panel")}
          >
            {n}
          </Link>
        ),
      )}
      {step(page + 1, words.older)}
    </nav>
  );
}
