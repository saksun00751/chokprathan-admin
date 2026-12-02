"use client";

import { useLayoutEffect, useState, useTransition } from "react";
import { useConfirm } from "@/components/admin/confirm";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import type { ActionResult } from "@/lib/action";
import { deleteLineHistoryAction, loadLineContactsAction, setLineRecordingAction } from "@/server/actions/line";

export interface LineContact {
  mid: string;
  name: string;
  recorded: boolean;
  messages: number;
}

/** A long friend list is narrowed by searching rather than shown whole. */
const SHOWN = 100;

export function LineContacts({ contacts, connected, retentionDays }: { contacts: LineContact[]; connected: boolean; retentionDays: number }) {
  const l = useI18n().t.admin.line;
  const ask = useConfirm();
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [pending, start] = useTransition();
  const needle = search.trim().toLocaleLowerCase();
  /** The list just read from LINE; held only while this page is on screen. */
  const [friends, setFriends] = useState<{ mid: string; name: string }[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, startLoading] = useTransition();
  // Next.js keeps a page left behind alive but hidden, which runs this: coming back starts empty.
  useLayoutEffect(
    () => () => {
      setFriends(null);
      setFailed(false);
      setSearch("");
    },
    [],
  );

  const kept = new Set(contacts.map((c) => c.mid));
  const others = (friends ?? [])
    .filter((f) => !kept.has(f.mid))
    .map((f) => ({ ...f, recorded: false, messages: 0 }))
    .sort((a, b) => a.name.localeCompare(b.name, "th"));
  const people: LineContact[] = [...contacts, ...others];
  const found = people.filter((c) => c.name.toLocaleLowerCase().includes(needle));

  const load = () => {
    setFriends(null);
    setFailed(false);
    startLoading(async () => {
      const r = await loadLineContactsAction();
      if (r.ok) setFriends(r.friends);
      else {
        setFailed(true);
        toast.error(r.error);
      }
    });
  };

  const run = (action: () => Promise<ActionResult>) =>
    start(async () => {
      const r = await action();
      if (r.ok) toast.success(r.message ?? "");
      else toast.error(r.error);
    });

  const record = async (c: LineContact, on: boolean) => {
    // Recording starts only after a clear yes; stopping needs none.
    if (on && !(await ask({ title: fmt(l.recordTitle, { name: c.name }), note: l.recordNote, confirmLabel: l.recordConfirm })).ok) return;
    run(() => setLineRecordingAction(c.mid, on, c.name));
  };

  const remove = async (c: LineContact) => {
    const answer = await ask({ title: fmt(l.deleteTitle, { name: c.name }), note: fmt(l.deleteNote, { n: c.messages }), tone: "danger", confirmLabel: l.deleteHistory });
    if (answer.ok) run(() => deleteLineHistoryAction(c.mid));
  };

  return (
    <Card className="mt-6 flex max-w-xl flex-col gap-3 p-5">
      <h2 className="text-lg font-semibold text-ink">{l.people}</h2>
      <p className="text-sm text-ink-2">{fmt(l.peopleNote, { days: retentionDays })}</p>
      <p className="text-sm font-medium text-ink">{fmt(l.chosen, { n: contacts.filter((c) => c.recorded).length })}</p>
      <div className="flex flex-col items-start gap-2">
        <Button variant="secondary" loading={loading} disabled={!connected} onClick={load}>
          {friends ? l.reloadFriends : l.loadFriends}
        </Button>
        <p role="status" className={failed ? "text-sm text-danger" : "text-sm text-ink-3"}>
          {!connected ? l.notConnected : loading ? l.loadingFriends : failed ? l.loadFailed : friends ? l.loadedNote : l.loadNote}
        </p>
      </div>
      {people.length === 0 ? (
        friends && <p className="text-sm text-ink-3">{l.noPeople}</p>
      ) : (
        <>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={l.search}
            aria-label={l.search}
            className="h-10 rounded-control border border-line-strong bg-surface px-3"
          />
          <ul className="max-h-[28rem] divide-y divide-line overflow-y-auto">
            {found.slice(0, SHOWN).map((c) => (
              <li key={c.mid} className="flex items-center gap-3 py-2">
                <label className="flex min-w-0 flex-1 items-center gap-3 text-sm">
                  <input type="checkbox" checked={c.recorded} disabled={pending} onChange={(e) => void record(c, e.target.checked)} className="size-4" />
                  <span className="truncate text-ink">{c.name || "-"}</span>
                </label>
                {c.messages > 0 && (
                  <Button variant="secondary" size="sm" disabled={pending} onClick={() => void remove(c)}>
                    {l.deleteHistory}
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {found.length === 0 && <p className="text-sm text-ink-3">{l.noMatch}</p>}
          {found.length > SHOWN && <p className="text-sm text-ink-3">{fmt(l.more, { n: found.length - SHOWN })}</p>}
        </>
      )}
    </Card>
  );
}
