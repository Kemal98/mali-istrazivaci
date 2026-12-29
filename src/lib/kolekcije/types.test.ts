import { describe, expect, it } from "vitest";
import {
  ZADANE_POSTAVKE,
  carouselLink,
  cijeneUKolekciji,
  danasSarajevo,
  doBesplatne,
  dostavaZa,
  faza,
  redoslijedZaCarousel,
  sanitizeKolekcija,
  sanitizeKolekcije,
  sanitizePostavke,
} from "./types";

describe("cijeneUKolekciji", () => {
  it("bez cijene u kolekciji važi cijena proizvoda, precrtana samo ako je stvarno veća", () => {
    expect(cijeneUKolekciji({ akcijskaCijena: null }, 24, null)).toEqual({ cijena: 24, redovna: null, popust: 0 });
    expect(cijeneUKolekciji({ akcijskaCijena: null }, 24, 30)).toEqual({ cijena: 24, redovna: 30, popust: 20 });
    expect(cijeneUKolekciji({ akcijskaCijena: null }, 24, 20)).toEqual({ cijena: 24, redovna: null, popust: 0 });
  });

  it("niža cijena u kolekciji: precrtana je redovna (ili stara ako je veća)", () => {
    expect(cijeneUKolekciji({ akcijskaCijena: 19 }, 24, null)).toEqual({ cijena: 19, redovna: 24, popust: 21 });
    expect(cijeneUKolekciji({ akcijskaCijena: 19 }, 24, 30)).toEqual({ cijena: 19, redovna: 30, popust: 37 });
  });

  it("cijena u kolekciji koja nije niža se ignoriše (nema lažnog popusta)", () => {
    expect(cijeneUKolekciji({ akcijskaCijena: 24 }, 24, null).cijena).toBe(24);
    expect(cijeneUKolekciji({ akcijskaCijena: 40 }, 24, null)).toEqual({ cijena: 24, redovna: null, popust: 0 });
    expect(cijeneUKolekciji({ akcijskaCijena: 0 }, 24, null).cijena).toBe(24);
  });
});

describe("dostava", () => {
  it("10 KM jednom; besplatna dostava je isključena dok je admin ne uključi", () => {
    expect(ZADANE_POSTAVKE.besplatnaDostava).toBe(false);
    expect(dostavaZa(500, ZADANE_POSTAVKE)).toBe(10);
    expect(doBesplatne(500, ZADANE_POSTAVKE)).toBeNull();
  });

  it("uključena besplatna dostava važi od praga", () => {
    const p = { ...ZADANE_POSTAVKE, besplatnaDostava: true, pragBesplatne: 60 };
    expect(dostavaZa(59.99, p)).toBe(10);
    expect(dostavaZa(60, p)).toBe(0);
    expect(doBesplatne(43, p)).toBe(17);
    expect(doBesplatne(80, p)).toBe(0);
  });

  it("uključena bez praga = ne važi", () => {
    const p = { ...ZADANE_POSTAVKE, besplatnaDostava: true, pragBesplatne: 0 };
    expect(dostavaZa(1000, p)).toBe(10);
    expect(doBesplatne(1000, p)).toBeNull();
  });
});

describe("faza", () => {
  const k = { status: "published" as const, pocetak: "", kraj: "" };
  it("samo objavljena u periodu je aktivna", () => {
    expect(faza(k, "2026-12-28")).toBe("aktivna");
    expect(faza({ ...k, status: "draft" }, "2026-12-28")).toBe("nacrt");
    expect(faza({ ...k, status: "archived" }, "2026-12-28")).toBe("arhivirana");
    expect(faza({ ...k, pocetak: "2026-12-29" }, "2026-12-28")).toBe("uskoro");
    expect(faza({ ...k, kraj: "2026-12-27" }, "2026-12-28")).toBe("zavrsena");
    // zadnji dan je uključen
    expect(faza({ ...k, pocetak: "2026-12-28", kraj: "2026-12-28" }, "2026-12-28")).toBe("aktivna");
  });

  it("datum je po Sarajevu", () => {
    // 23:30 UTC 31.12. je već 1.1. u Sarajevu
    expect(danasSarajevo(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
  });
});

describe("sanitize", () => {
  it("čisti kolekciju: slug, duple stavke, nevažeće cijene, prazna pitanja", () => {
    const k = sanitizeKolekcija({
      naslov: "Igračke za Bebe!",
      status: "nesto",
      proizvodi: [
        { productId: "p1", akcijskaCijena: "19" },
        { productId: "p1" },
        { productId: "p2", akcijskaCijena: -5, oznaka: "hit", istaknut: "da" },
        { productId: "" },
      ],
      faq: [{ pitanje: "", odgovor: "x" }, { pitanje: "Dostava?", odgovor: "10 KM" }],
      pocetak: "28.12.2026",
    });
    expect(k.slug).toBe("igracke-za-bebe");
    expect(k.status).toBe("draft");
    expect(k.proizvodi).toEqual([
      { productId: "p1", istaknut: false, oznaka: "", akcijskaCijena: 19 },
      { productId: "p2", istaknut: false, oznaka: "", akcijskaCijena: null },
    ]);
    expect(k.faq).toEqual([{ pitanje: "Dostava?", odgovor: "10 KM" }]);
    expect(k.pocetak).toBe("");
  });

  it("slugovi u listi su jedinstveni", () => {
    const l = sanitizeKolekcije([{ id: "a", slug: "bebe" }, { id: "b", slug: "bebe" }]);
    expect(l.map((k) => k.slug)).toEqual(["bebe", "bebe-2"]);
  });

  it("postavke korpe: besplatna dostava samo eksplicitno uključena", () => {
    expect(sanitizePostavke({}).besplatnaDostava).toBe(false);
    expect(sanitizePostavke({ besplatnaDostava: "true" }).besplatnaDostava).toBe(false);
    expect(sanitizePostavke({ besplatnaDostava: true, pragBesplatne: "60" })).toMatchObject({
      besplatnaDostava: true,
      pragBesplatne: 60,
    });
    expect(sanitizePostavke({ pragBesplatne: -4 }).pragBesplatne).toBe(0);
  });
});

describe("carousel", () => {
  it("link vodi na kolekciju s proizvodom prvim", () => {
    expect(carouselLink("https://www.maliistrazivaci.ba", "bebe", "vodena-podloga")).toBe(
      "https://www.maliistrazivaci.ba/kolekcije/bebe?proizvod=vodena-podloga"
    );
  });

  it("proizvod iz linka ide prvi, ostali zadržavaju redoslijed; nepoznat slug ne mijenja ništa", () => {
    const l = [{ slug: "a" }, { slug: "b" }, { slug: "c" }];
    expect(redoslijedZaCarousel(l, "c").map((x) => x.slug)).toEqual(["c", "a", "b"]);
    expect(redoslijedZaCarousel(l, "a").map((x) => x.slug)).toEqual(["a", "b", "c"]);
    expect(redoslijedZaCarousel(l, "x").map((x) => x.slug)).toEqual(["a", "b", "c"]);
    expect(redoslijedZaCarousel(l, undefined).map((x) => x.slug)).toEqual(["a", "b", "c"]);
  });
});
