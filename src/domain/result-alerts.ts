/** Alerts about automatic results sent to LINE: what is new since the last send, and the message. */

export type AlertKind = "changed" | "canceled" | "held" | "awaiting" | "fetchDown";

export interface Alert {
  /** Sent once per key: "changed:12", "fetchDown:<last ok time>". */
  key: string;
  kind: AlertKind;
  /** One line, already in the alert language. */
  line: string;
}

/** Keys already sent, with when. */
export type Sent = Record<string, number>;

/** Kept long enough to outlive the three-day fetch window, so nothing is sent twice. */
export const SENT_KEEP_MS = 7 * 24 * 60 * 60_000;

/** The fetch is reported as down when nothing succeeded for this long. */
export const FETCH_DOWN_AFTER_MS = 15 * 60_000;

/** LINE refuses a text message over 5,000 characters. */
export const MAX_TEXT = 5000;

const ORDER: AlertKind[] = ["changed", "canceled", "held", "awaiting", "fetchDown"];

export function unsent(alerts: readonly Alert[], sent: Sent): Alert[] {
  const seen = new Set<string>();
  return alerts
    .filter((a) => !(a.key in sent) && !seen.has(a.key) && seen.add(a.key))
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}

/** Marks these keys sent at `now` and forgets keys older than the keep time. */
export function markSent(sent: Sent, keys: readonly string[], now: number): Sent {
  const out: Sent = {};
  for (const [k, at] of Object.entries(sent)) if (now - at < SENT_KEEP_MS) out[k] = at;
  for (const k of keys) out[k] = now;
  return out;
}

/**
 * One message for a batch: a title, then a line per alert. Past the LINE limit the rest is cut and
 * counted, so the reader knows to open the back office. Returns the keys that made it in.
 */
export function compose(title: string, more: string, alerts: readonly Alert[]): { text: string; keys: string[] } {
  const lines = [title];
  const keys: string[] = [];
  let size = title.length;
  for (const [i, a] of alerts.entries()) {
    const rest = alerts.length - i - 1;
    const tail = rest > 0 ? more.replace("{n}", String(rest)).length + 1 : 0;
    if (size + 1 + a.line.length + tail > MAX_TEXT) {
      lines.push(more.replace("{n}", String(alerts.length - i)));
      // Cut alerts are marked sent too: the back office lists every one of them.
      keys.push(...alerts.slice(i).map((x) => x.key));
      break;
    }
    lines.push(a.line);
    keys.push(a.key);
    size += 1 + a.line.length;
  }
  return { text: lines.join("\n"), keys };
}

/** "Uxxxxxxxx…, Cxxxx…" from the env: user, group and room IDs, the only targets a push takes. */
export function recipients(raw: string | undefined): string[] {
  const ids = (raw ?? "").split(/[\s,]+/).filter(Boolean);
  return [...new Set(ids.filter((id) => /^[UCR][0-9a-f]{32}$/.test(id)))];
}
