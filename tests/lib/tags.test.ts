import { describe, it, expect } from "vitest";
import { parseTags, normalizeTags, serializeTags, withParsedTags } from "@/lib/tags";

describe("parseTags", () => {
  it("splits, trims, and drops empties", () => {
    expect(parseTags("rust, backend ,, cli")).toEqual(["rust", "backend", "cli"]);
  });

  it("returns an empty array for an empty string", () => {
    expect(parseTags("")).toEqual([]);
  });
});

describe("normalizeTags", () => {
  it("de-dupes case-insensitively, keeping the first casing seen", () => {
    expect(normalizeTags(["Rust", "backend", "rust", "RUST"])).toEqual(["Rust", "backend"]);
  });

  it("drops blanks and caps tag length", () => {
    const long = "x".repeat(60);
    expect(normalizeTags(["  ", "", long])).toEqual([long.slice(0, 40)]);
  });

  it("caps the number of tags", () => {
    const many = Array.from({ length: 25 }, (_, i) => `t${i}`);
    expect(normalizeTags(many)).toHaveLength(20);
  });
});

describe("serializeTags / withParsedTags round-trip", () => {
  it("round-trips through a csv string", () => {
    const csv = serializeTags(["rust", "backend"]);
    expect(parseTags(csv)).toEqual(["rust", "backend"]);
  });

  it("maps a db row's csv tags to an array", () => {
    expect(withParsedTags({ id: "n1", tags: "a,b" })).toEqual({ id: "n1", tags: ["a", "b"] });
  });
});
