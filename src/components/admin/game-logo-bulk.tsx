"use client";

import { Images } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { matchLogoFiles, MAX_BULK_FILES, willSave, type AdminProduct, type LogoMatch, type MatchStatus } from "@/domain/game-admin";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { setGameIconAction, setGameLogoAction } from "@/server/actions/admin";

type Result = { state: "sending" } | { state: "saved" } | { state: "failed"; error: string };
type Row = LogoMatch<File> & { preview: string; result?: Result };

/** Logos or icons for many providers at once: files are matched by name, checked on screen, then saved one by one. */
export function GameLogoBulk({ products, picture }: { products: AdminProduct[]; picture: "logo" | "icon" }) {
  const ga = useI18n().t.admin.content.games;
  const toast = useToast();
  const title = picture === "icon" ? ga.iconBulkButton : ga.bulkButton;
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const stop = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  // Preview addresses are released when the picked files change or the page is left.
  const previews = useRef<string[]>([]);
  const release = () => {
    previews.current.forEach((url) => URL.revokeObjectURL(url));
    previews.current = [];
  };
  useEffect(() => release, []);

  const pick = (list: FileList | null) => {
    const files = Array.from(list ?? []);
    if (files.length === 0) return;
    if (files.length > MAX_BULK_FILES) return toast.error(fmt(ga.bulkTooMany, { n: MAX_BULK_FILES }));
    release();
    // Matched once, against the list as it was: saving changes the list but not these verdicts.
    const next = matchLogoFiles(files, products, picture).map((m) => ({ ...m, preview: URL.createObjectURL(m.file) }));
    previews.current = next.map((r) => r.preview);
    setRows(next);
  };

  const clear = () => {
    release();
    setRows([]);
  };

  const send = async (targets: number[]) => {
    setBusy(true);
    stop.current = false;
    const mark = (i: number, result: Result) => setRows((all) => all.map((r, j) => (j === i ? { ...r, result } : r)));
    // One at a time: each request has a size limit, and a failure names its own file.
    for (const i of targets) {
      if (stop.current) break;
      mark(i, { state: "sending" });
      const form = new FormData();
      form.set("image", rows[i].file);
      try {
        const r = await (picture === "icon" ? setGameIconAction : setGameLogoAction)(rows[i].productId!, form);
        mark(i, r.ok ? { state: "saved" } : { state: "failed", error: r.error });
      } catch {
        mark(i, { state: "failed", error: ga.bulkFailed });
      }
    }
    setBusy(false);
  };

  const indexes = (test: (r: Row) => boolean) => rows.flatMap((r, i) => (test(r) ? [i] : []));
  const waiting = indexes((r) => willSave(r.status) && !r.result);
  const failed = indexes((r) => r.result?.state === "failed");
  const total = rows.filter((r) => willSave(r.status)).length;
  const done = rows.filter((r) => r.result?.state === "saved").length;

  const verdict: Record<MatchStatus, string> = {
    new: ga.matchNew,
    replace: picture === "icon" ? ga.matchReplaceIcon : ga.matchReplace,
    unknown: ga.matchUnknown,
    duplicate: ga.matchDuplicate,
    tooBig: ga.matchTooBig,
    badType: ga.matchBadType,
  };

  return (
    <>
      <Button variant={picture === "icon" ? "secondary" : "primary"} size="sm" onClick={() => setOpen(true)}>
        <Images className="size-4" aria-hidden="true" />
        {title}
      </Button>
      <Sheet
        size="lg"
        open={open}
        // Closing would hide the progress of files still being sent.
        onClose={() => {
          if (busy) return;
          clear();
          setOpen(false);
        }}
        title={title}
        description={fmt(ga.bulkHint, { n: MAX_BULK_FILES })}
        footer={
          rows.length > 0 && (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <span className="mr-auto text-sm text-ink-2" aria-live="polite">
                {fmt(ga.bulkProgress, { done, total })}
              </span>
              {busy ? (
                <Button variant="secondary" onClick={() => (stop.current = true)}>
                  {ga.bulkStop}
                </Button>
              ) : (
                <>
                  <Button variant="secondary" onClick={clear}>
                    {ga.bulkReset}
                  </Button>
                  {failed.length > 0 && (
                    <Button variant="secondary" onClick={() => send(failed)}>
                      {ga.bulkRetry}
                    </Button>
                  )}
                </>
              )}
              <Button loading={busy} disabled={waiting.length === 0} onClick={() => send(waiting)}>
                {fmt(ga.bulkSave, { n: waiting.length })}
              </Button>
            </div>
          )
        }
      >
        {rows.length === 0 ? (
          <button
            type="button"
            onClick={() => input.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              pick(e.dataTransfer.files);
            }}
            className="grid min-h-40 w-full place-items-center rounded-card border-2 border-dashed border-line-strong bg-panel px-4 text-sm font-semibold text-ink-2 hover:border-brand"
          >
            {ga.bulkPick}
          </button>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((r, i) => (
              <li key={i} className="flex items-center gap-3 py-2 text-sm">
                <span className={`block h-10 ${picture === "icon" ? "w-10" : "w-16"} shrink-0 overflow-hidden rounded-control bg-ink p-1`}>
                  {r.status !== "badType" && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.preview} alt="" className="size-full min-h-0 object-contain" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{r.file.name}</span>
                  <span className="block truncate text-xs text-ink-3">{r.productName ?? "—"}</span>
                </span>
                <span
                  className={`max-w-[45%] text-right text-xs font-semibold ${
                    r.result?.state === "saved" ? "text-success" : r.result?.state === "failed" ? "text-danger" : willSave(r.status) ? "text-ink-2" : "text-warning"
                  }`}
                >
                  {r.result?.state === "saved" ? ga.bulkSaved : r.result?.state === "sending" ? ga.bulkSending : r.result?.state === "failed" ? r.result.error : verdict[r.status]}
                </span>
              </li>
            ))}
          </ul>
        )}
        <input
          ref={input}
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          tabIndex={-1}
          aria-label={ga.bulkPick}
          onChange={(e) => {
            pick(e.target.files);
            e.target.value = "";
          }}
        />
      </Sheet>
    </>
  );
}
