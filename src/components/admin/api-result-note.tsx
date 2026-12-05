"use client";

import Link from "next/link";
import { fetchedKey, type Fetched } from "@/domain/result-values";
import { useI18n } from "@/i18n/client";
import { fmt, formatDateTime } from "@/i18n/format";

/** The warning that the API has answered differently, with what it said first and what it says now. */
export function ApiChanged({ api, className }: { api: Fetched; className?: string }) {
  const { t } = useI18n();
  const a = t.admin.ops.results.api;
  const say = (v: { number: string | null; under: string | null; canceled: boolean } | null) => (!v ? "-" : v.canceled ? a.noDraw : `${v.number ?? "-"} · ${v.under ?? "-"}`);
  return (
    <p role="alert" className={`font-medium text-danger ${className ?? ""}`}>
      {a.changed} <span className="tnum block">{fmt(a.changedValues, { first: say(api), latest: say(api.latest) })}</span>
    </p>
  );
}

/** Under a result form: what the API said, and the tick without which its numbers are not sent. */
export function ApiResultNote({
  api,
  source,
  tick,
  onTick,
  roundHref,
  label,
  rest,
}: {
  api: Fetched;
  source: "api" | "edited" | "typed";
  /** the key of the answer staff ticked */
  tick: string | undefined;
  onTick: (key: string | undefined) => void;
  /** where a cancelled draw is dealt with; left out on that page itself */
  roundHref?: string;
  /** lottery and round, read out with the tick */
  label: string;
  /** the form has boxes the API cannot fill */
  rest?: boolean;
}) {
  const { lang, t } = useI18n();
  const a = t.admin.ops.results.api;
  const values = { number: api.number ?? "-", under: api.under ?? "-", time: formatDateTime(api.fetchedAt, lang) };
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      {api.canceled ? (
        <p className="text-danger">
          {a.canceled}{" "}
          {roundHref && (
            <Link href={roundHref} className="font-semibold underline">
              {a.openRound}
            </Link>
          )}
        </p>
      ) : (
        <p className="tnum text-xs text-ink-2">{fmt(source === "edited" ? a.edited : a.fromApi, values)}</p>
      )}
      {rest && !api.canceled && <p className="text-xs font-medium">{a.typeThrees}</p>}
      {api.changed && <ApiChanged api={api} />}
      {source === "api" && (
        <label className="inline-flex items-center gap-2 font-medium">
          <input
            type="checkbox"
            checked={tick === fetchedKey(api)}
            onChange={(e) => onTick(e.target.checked ? fetchedKey(api) : undefined)}
            aria-label={`${label} ${a.checked}`}
            className="size-4 accent-[var(--color-brand)]"
          />
          {a.checked}
        </label>
      )}
    </div>
  );
}
