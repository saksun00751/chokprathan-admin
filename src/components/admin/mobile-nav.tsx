"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/client";
import { AdminNav, type NavState } from "./nav";

/** Where the side menu takes over from the drawer (Tailwind's `lg`). */
const WIDE = "(min-width: 1024px)";

/** The back office menu on narrow screens: a button in the header opens it as a drawer. */
export function MobileNav({ pathname, state, brand }: { pathname: string | null; state: NavState | null; brand: React.ReactNode }) {
  const { t } = useI18n();
  const sh = t.admin.shell;
  const ref = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  // Remembers the page it was opened on, so any navigation (the back button too) closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn !== null && openOn === pathname;
  const close = () => setOpenOn(null);
  const waiting = state ? state.badges.finance + state.badges.results + state.badges.approvals : 0;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // Start on the close button, not on whatever link comes first.
      closeRef.current?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // A modal left open behind the wide layout would keep the whole page unclickable.
  useEffect(() => {
    const wide = window.matchMedia(WIDE);
    const onChange = () => wide.matches && setOpenOn(null);
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, []);

  return (
    <div className="lg:hidden">
      <button
        type="button"
        aria-label={waiting ? `${sh.menuLabel} (${waiting})` : sh.menuLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={pathname === null}
        onClick={() => setOpenOn(pathname)}
        className="relative -ml-2 grid size-11 place-items-center rounded-control text-ink-2 hover:bg-panel hover:text-ink"
      >
        <Menu className="size-6" aria-hidden="true" />
        {waiting > 0 && <span className="absolute top-2 right-2 size-2.5 rounded-full bg-gold ring-2 ring-surface" />}
      </button>
      <dialog
        ref={ref}
        aria-label={sh.menuLabel}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
        onClick={(e) => {
          // The backdrop, or a link: choosing the page already open closes the menu too.
          if (e.target === e.currentTarget || (e.target as HTMLElement).closest("a")) close();
        }}
        className="drawer"
      >
        {open && (
          <div className="flex h-full flex-col">
            <div className="flex h-14 shrink-0 items-center gap-2.5 pr-2 pl-5">
              <Link href="/" className="flex min-w-0 flex-1 items-center gap-2.5">
                {brand}
                <span className="truncate font-semibold">{sh.title}</span>
              </Link>
              <button
                ref={closeRef}
                type="button"
                onClick={close}
                aria-label={t.common.close}
                className="grid size-11 place-items-center rounded-full text-on-deep-2 hover:bg-white/10 hover:text-white"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>
            <AdminNav pathname={pathname} state={state} />
          </div>
        )}
      </dialog>
    </div>
  );
}

export function ActiveMobileNav({ state, brand }: { state: NavState; brand: React.ReactNode }) {
  return <MobileNav pathname={usePathname()} state={state} brand={brand} />;
}
