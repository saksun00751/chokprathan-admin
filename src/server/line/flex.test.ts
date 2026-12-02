import { describe, expect, test } from "vitest";
import { flexText } from "./flex";

const text = (t: string) => ({ type: "text", text: t });
const box = (layout: string, ...contents: unknown[]) => ({ type: "box", layout, contents });
const card = (node: unknown) => flexText(JSON.stringify(node));

describe("a LINE card as text", () => {
  test("reads the parts in order, one line each", () => {
    expect(card({ type: "bubble", header: box("vertical", text("หัว")), body: box("vertical", text("หนึ่ง"), text("สอง")), footer: box("vertical", text("ท้าย")) })).toBe("หัว\nหนึ่ง\nสอง\nท้าย");
  });

  test("keeps a label and its value on one line", () => {
    const body = box("vertical", box("baseline", text("ยอดเงิน"), text("100.00")), box("horizontal", text("เวลา"), text("13:00")));
    expect(card({ type: "bubble", body })).toBe("ยอดเงิน 100.00\nเวลา 13:00");
  });

  test("keeps lines apart when a row holds a column of them", () => {
    const body = box("horizontal", { type: "image", url: "https://x" }, box("vertical", text("ชื่อ"), text("รายละเอียด")));
    expect(card({ type: "bubble", body })).toBe("ชื่อ\nรายละเอียด");
  });

  test("joins the pieces of a styled text", () => {
    const styled = { type: "text", contents: [{ type: "span", text: "฿" }, { type: "span", text: "100" }] };
    expect(card({ type: "bubble", body: box("vertical", styled) })).toBe("฿100");
  });

  test("separates the cards of a carousel", () => {
    const bubble = (t: string) => ({ type: "bubble", body: box("vertical", text(t)) });
    expect(card({ type: "carousel", contents: [bubble("ก"), bubble("ข")] })).toBe("ก\n\nข");
  });

  test("leaves out buttons, pictures, links and empty text", () => {
    const body = box("vertical", { type: "button", action: { type: "uri", label: "กด", uri: "https://x" } }, { type: "image", url: "https://x" }, text("  "), text("เนื้อหา"));
    expect(card({ type: "bubble", body })).toBe("เนื้อหา");
  });

  test("is null when there is nothing to read", () => {
    for (const bad of [undefined, "", "not json", "null", "[]", JSON.stringify({ type: "bubble" })]) expect(flexText(bad)).toBeNull();
  });

  test("survives a card nested absurdly deep", () => {
    let node: unknown = text("ลึก");
    for (let i = 0; i < 500; i++) node = box("vertical", node);
    expect(() => card({ type: "bubble", body: node })).not.toThrow();
  });

  test("is cut at the message limit", () => {
    expect(card({ type: "bubble", body: box("vertical", text("ก".repeat(20_000))) })).toHaveLength(10_000);
  });
});
