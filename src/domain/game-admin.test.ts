import { describe, expect, test } from "vitest";
import { filterProducts, isProductId, matchLogoFiles, MAX_LOGO_BYTES, NO_FILTER, willSave, type AdminProduct } from "./game-admin";

const p = (id: string, over: Partial<AdminProduct> = {}): AdminProduct => ({
  id,
  name: id,
  group: "slot",
  enabled: true,
  available: true,
  games: 1,
  logo: null,
  icon: null,
  ...over,
});
const list = [
  p("PGSOFT", { name: "PG Soft", logo: "game-a.webp" }),
  p("SEXY", { name: "Sexy Gaming", group: "casino", enabled: false }),
  p("NEWGRP", { group: "mystery" }),
  p("GONE", { available: false }),
];
const ids = (f: Partial<typeof NO_FILTER>) => filterProducts(list, { ...NO_FILTER, ...f }).map((x) => x.id);

describe("filterProducts", () => {
  test("shows everything with no filter", () => expect(ids({})).toEqual(["PGSOFT", "SEXY", "NEWGRP", "GONE"]));
  test("finds part of a name or id, whatever the case", () => {
    expect(ids({ query: "  pg so " })).toEqual(["PGSOFT"]);
    expect(ids({ query: "sex" })).toEqual(["SEXY"]);
  });
  test("counts an unknown group as other", () => expect(ids({ group: "other" })).toEqual(["NEWGRP"]));
  test("on and off leave out what the aggregator does not offer", () => {
    expect(ids({ status: "on" })).toEqual(["PGSOFT", "NEWGRP"]);
    expect(ids({ status: "off" })).toEqual(["SEXY"]);
    expect(ids({ status: "unavailable" })).toEqual(["GONE"]);
  });
  test("finds providers with no logo", () => expect(ids({ status: "nologo" })).toEqual(["SEXY", "NEWGRP", "GONE"]));
  test("finds providers with no icon", () => expect(ids({ status: "noicon" })).toEqual(["PGSOFT", "SEXY", "NEWGRP", "GONE"]));
  test("combines filters", () => expect(ids({ status: "nologo", group: "casino", query: "se" })).toEqual(["SEXY"]));
});

describe("matchLogoFiles", () => {
  const file = (name: string, size = 10, type = "image/png") => ({ name, size, type });
  const match = (...files: ReturnType<typeof file>[]) => matchLogoFiles(files, list).map((m) => [m.productId, m.status]);

  test("matches a file name to a product id, whatever the case", () => {
    expect(match(file("sexy.PNG"), file("pgsoft.webp", 10, "image/webp"))).toEqual([
      ["SEXY", "new"],
      ["PGSOFT", "replace"],
    ]);
  });
  test("judges new or replace by the picture being uploaded", () => {
    expect(matchLogoFiles([file("pgsoft.png")], list, "icon")[0].status).toBe("new");
    expect(matchLogoFiles([file("sexy.png")], [p("SEXY", { icon: "icon-sexy-0a1b2c3d.webp" })], "icon")[0].status).toBe("replace");
  });
  test("skips unknown names, including a product's display name", () => expect(match(file("PG Soft.png"))).toEqual([[null, "unknown"]]));
  test("skips every file when two name the same product", () => {
    expect(match(file("SEXY.png"), file("sexy.jpg", 10, "image/jpeg"))).toEqual([
      ["SEXY", "duplicate"],
      ["SEXY", "duplicate"],
    ]);
  });
  test("skips files that are too big or not PNG, JPG or WebP", () => {
    expect(match(file("SEXY.png", MAX_LOGO_BYTES + 1), file("PGSOFT.svg", 10, "image/svg+xml"), file("GONE.png", MAX_LOGO_BYTES))).toEqual([
      ["SEXY", "tooBig"],
      [null, "badType"],
      ["GONE", "new"],
    ]);
  });
  test("saves only new and replacing files", () => {
    expect((["new", "replace", "unknown", "duplicate", "tooBig", "badType"] as const).filter(willSave)).toEqual(["new", "replace"]);
  });
});

test("accepts only product ids", () => {
  expect(["PGSOFT", "1UP_SPIN"].every(isProductId)).toBe(true);
  expect(["", "a b", "x".repeat(41), 5, null].some(isProductId)).toBe(false);
});
