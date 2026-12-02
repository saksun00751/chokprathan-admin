/** The words on a LINE Flex card, as plain text laid out the way the card reads. Pure. */
import { MESSAGE_MAX } from "@/domain/line";

const DEPTH_MAX = 30;

type Node = Record<string, unknown>;
const isNode = (v: unknown): v is Node => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** The lines of one component. Buttons, pictures and separators have none. */
function lines(node: unknown, depth: number): string[] {
  if (!isNode(node) || depth > DEPTH_MAX) return [];
  if (node.type === "text") {
    // A styled text is split into spans.
    const spans = list(node.contents).map((s) => (isNode(s) && typeof s.text === "string" ? s.text : ""));
    const text = (spans.length ? spans.join("") : typeof node.text === "string" ? node.text : "").trim();
    return text ? [text] : [];
  }
  if (node.type === "box") {
    const parts = list(node.contents).map((c) => lines(c, depth + 1));
    // A row of single words (a label and its value) reads as one line.
    const row = (node.layout === "horizontal" || node.layout === "baseline") && parts.every((p) => p.length <= 1);
    const all = parts.flat();
    return row && all.length ? [all.join(" ")] : all;
  }
  return ["header", "hero", "body", "footer"].flatMap((k) => lines(node[k], depth + 1));
}

/** The text of a card's FLEX_JSON; null when there is none to read. */
export function flexText(json: string | undefined): string | null {
  let card: unknown;
  try {
    card = JSON.parse(json ?? "");
  } catch {
    return null;
  }
  const bubbles = isNode(card) && card.type === "carousel" ? list(card.contents) : [card];
  const text = bubbles
    .map((b) => lines(b, 0).join("\n"))
    .filter(Boolean)
    .join("\n\n");
  return text ? text.slice(0, MESSAGE_MAX) : null;
}
