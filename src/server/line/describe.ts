/**
 * A LINE failure as one safe log entry. The library's errors can carry tokens, ids and sign-in links,
 * so only the name, the message, LINE's code and reason, and the stack are kept, with anything
 * long or link-like masked.
 */
const mask = (text: string) =>
  text
    .replace(/\b[a-z]+:\/\/\S+/gi, "<link>")
    .replace(/[A-Za-z0-9+/=_.-]{24,}/g, "<hidden>")
    .slice(0, 300);

export function describeFailure(error: unknown): string {
  if (!(error instanceof Error)) return mask(String(error));
  const data = ((error as { data?: unknown }).data ?? {}) as Record<string, unknown>;
  const detail = ["code", "reason"]
    .filter((k) => ["string", "number"].includes(typeof data[k]))
    .map((k) => ` ${k}=${mask(String(data[k]))}`)
    .join("");
  // Stack lines are "at function (file:line:column)": where it happened, no values.
  const at = (error.stack ?? "")
    .split("\n")
    .filter((line) => /^\s+at /.test(line))
    .slice(0, 6);
  return [`${error.name}: ${mask(error.message)}${detail}`, ...at].join("\n");
}

/**
 * The library reports trouble only through its "log" event, among all its ordinary traffic. Returns
 * the lines worth writing (trouble), null for everything else; request and response data never.
 */
export function describeLibraryLog(type: string, data: unknown): string | null {
  if (!/error|died|fail|can't/i.test(type)) return null;
  const error = (data as { error?: unknown } | null | undefined)?.error;
  return error === undefined ? mask(type) : `${mask(type)}: ${describeFailure(error)}`;
}
