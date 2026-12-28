import { describe, expect, it } from "vitest";
import { akcijskaCijena, sanitizeAkcije } from "./types";

describe("akcijskaCijena", () => {
  it("bez upisane akcijske cijene ostaje obična cijena proizvoda", () => {
    expect(akcijskaCijena({ cijene: {} }, "p1", 29, 39)).toEqual({ cijena: 29, staraCijena: 39 });
    expect(akcijskaCijena({ cijene: {} }, "p1", 29, null)).toEqual({ cijena: 29, staraCijena: null });
  });

  it("akcijska cijena: precrtana je stara (ili obična) cijena", () => {
    expect(akcijskaCijena({ cijene: { p1: 24 } }, "p1", 29, 39)).toEqual({ cijena: 24, staraCijena: 39 });
    expect(akcijskaCijena({ cijene: { p1: 24 } }, "p1", 29, null)).toEqual({ cijena: 24, staraCijena: 29 });
  });

  it("akcijska veća od obične: nema precrtane", () => {
    expect(akcijskaCijena({ cijene: { p1: 35 } }, "p1", 29, null)).toEqual({ cijena: 35, staraCijena: null });
  });
});

describe("sanitizeAkcije", () => {
  it("čisti slug, kategoriju i cijene; duplikat sluga dobije -2", () => {
    const out = sanitizeAkcije([
      { id: "a", naslov: "Sniženje za bebe", kategorija: "bebe", aktivna: true, cijene: { p1: "24", p2: 0, p3: "x" } },
      { id: "b", naslov: "Sniženje za bebe", kategorija: "nepostoji", slug: "" },
    ]);
    expect(out[0]).toMatchObject({ slug: "snizenje-za-bebe", kategorija: "bebe", aktivna: true, cijene: { p1: 24 } });
    expect(out[1]).toMatchObject({ slug: "snizenje-za-bebe-2", kategorija: "bebe", aktivna: false, cijene: {} });
  });

  it("neispravan ulaz → prazna lista", () => {
    expect(sanitizeAkcije(null)).toEqual([]);
    expect(sanitizeAkcije({})).toEqual([]);
  });
});
