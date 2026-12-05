import type { ResultFormat } from "@/core/rules/types";
import { apiBoxes } from "./lotto-api";

/** What a result form holds while staff type: one string per box. */
export type ResultValues = { top3: string; bottom2: string; top4: string; first6: string; f1: string; f2: string; b1: string; b2: string };
export const EMPTY_RESULT: ResultValues = { top3: "", bottom2: "", top4: "", first6: "", f1: "", f2: "", b1: "", b2: "" };

/** What the result API said about one round. */
export interface Fetched {
  number: string | null;
  under: string | null;
  canceled: boolean;
  fetchedAt: number;
  /** the API has since answered differently */
  changed: boolean;
  /** what it answers now, once it has changed; null while unchanged or unreadable */
  latest: { number: string | null; under: string | null; canceled: boolean } | null;
}

/** The boxes the API fills; the rest of the form is typed by staff. */
type Boxes = Partial<ResultValues>;

export const boxesOf = (format: ResultFormat, f: Fetched | null): Boxes | null => (f && !f.canceled && f.number && f.under ? apiBoxes(format, f.number, f.under) : null);

/** A tick belongs to one answer of the API: when this changes, staff must look again. */
export const fetchedKey = (f: Fetched) => `${f.number}/${f.under}/${f.canceled}/${f.changed}/${f.latest?.number}/${f.latest?.under}/${f.latest?.canceled}`;

/**
 * What the boxes show and whether they may be sent. A fetched value alone is never sent: staff tick it
 * or change it first, so nothing is paid that nobody looked at.
 */
export function shownValues(typed: ResultValues | undefined, boxes: Boxes | null, checked: boolean): { values: ResultValues; source: "api" | "edited" | "typed"; send: boolean } {
  if (!boxes) return { values: typed ?? EMPTY_RESULT, source: "typed", send: true };
  const same = !typed || (Object.keys(boxes) as (keyof ResultValues)[]).every((k) => typed[k] === boxes[k]);
  if (same) return { values: typed ?? { ...EMPTY_RESULT, ...boxes }, source: "api", send: checked };
  return { values: typed, source: "edited", send: true };
}
