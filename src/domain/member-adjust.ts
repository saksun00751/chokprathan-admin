/** The member page's add/deduct box: staff pick the direction and type a plain amount. */

export type AdjustKind = "credit" | "points";
export type AdjustDirection = "add" | "deduct";

export const QUICK_AMOUNTS: Record<AdjustKind, number[]> = { credit: [100, 300, 500, 1000], points: [10, 50, 100, 500] };

/** What may stay in the amount field: digits, and a decimal point for credit. Never a sign. */
export function cleanAdjustInput(kind: AdjustKind, text: string): string {
  return text.replace(kind === "credit" ? /[^\d.]/g : /\D/g, "");
}

/** The signed amount to send (baht or points), or null when it cannot be saved. */
export function signedAdjust(kind: AdjustKind, direction: AdjustDirection, text: string): number | null {
  const shape = kind === "credit" ? /^(\d+(\.\d{0,2})?|\.\d{1,2})$/ : /^\d+$/;
  if (!shape.test(text)) return null;
  const n = Number(text);
  if (n === 0) return null;
  return direction === "add" ? n : -n;
}
