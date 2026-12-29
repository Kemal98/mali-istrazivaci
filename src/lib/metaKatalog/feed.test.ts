import { describe, expect, it } from "vitest";
import {
  PRAZNE_POSTAVKE,
  apsolutniUrl,
  provjeriStavku,
  renderFeedXml,
  sanitizePostavke,
  uFeedStavku,
  type FeedProizvod,
} from "./feed";

const base = (o: Partial<FeedProizvod> = {}): FeedProizvod => ({
  id: "prod_abc123",
  slug: "vesela-hobotnica",
  naziv: "Vesela hobotnica",
  cijena: 24,
  staraCijena: 49,
  shopKategorija: "bebe",
  rasprodano: false,
  nemaZaliha: false,
  slika: "https://x.supabase.co/storage/v1/object/public/media/h.webp",
  galerija: ["https://x.supabase.co/a.webp", "https://x.supabase.co/storage/v1/object/public/media/h.webp", "/img/b.webp"],
  opisi: ["", "**Svijetli** i pleše uz muziku, beba je prati pogledom i puže", "kratko"],
  postavke: { ...PRAZNE_POSTAVKE, ukljucen: true },
  ...o,
});

describe("uFeedStavku", () => {
  it("trajni ID, BAM s dvije decimale, akcija kao sale_price", () => {
    const s = uFeedStavku(base());
    expect(s.id).toBe("prod_abc123");
    expect(s.price).toBe("49.00 BAM");
    expect(s.sale_price).toBe("24.00 BAM");
    expect(s.link).toBe("https://www.maliistrazivaci.ba/vesela-hobotnica");
    expect(s.availability).toBe("in stock");
    expect(s.condition).toBe("new");
    expect(s.brand).toBe("Mali Istraživači");
  });

  it("bez akcije nema sale_price", () => {
    const s = uFeedStavku(base({ staraCijena: null, cijena: 19.5 }));
    expect(s.price).toBe("19.50 BAM");
    expect(s.sale_price).toBe("");
  });

  it("rasprodano ili bez zaliha → out of stock", () => {
    expect(uFeedStavku(base({ rasprodano: true })).availability).toBe("out of stock");
    expect(uFeedStavku(base({ nemaZaliha: true })).availability).toBe("out of stock");
  });

  it("opis: bez formatiranja, prvi neprazan; posebni naziv/opis/slika imaju prednost", () => {
    expect(uFeedStavku(base()).description).toBe("Svijetli i pleše uz muziku, beba je prati pogledom i puže");
    const s = uFeedStavku(
      base({ postavke: { ...PRAZNE_POSTAVKE, ukljucen: true, naziv: "Hobotnica za bebe", opis: "Kratko", slika: "/img/k.jpg" } })
    );
    expect(s.title).toBe("Hobotnica za bebe");
    expect(s.description).toBe("Kratko");
    expect(s.image_link).toBe("https://www.maliistrazivaci.ba/img/k.jpg");
  });

  it("dodatne slike: apsolutne, bez glavne i bez duplikata", () => {
    expect(uFeedStavku(base()).additional_image_link).toEqual([
      "https://x.supabase.co/a.webp",
      "https://www.maliistrazivaci.ba/img/b.webp",
    ]);
  });

  it("custom labels su neutralne šifre", () => {
    const s = uFeedStavku(
      base({ postavke: { ...PRAZNE_POSTAVKE, ukljucen: true, bestseller: true, visokaMarza: true } })
    );
    expect([s.custom_label_0, s.custom_label_1, s.custom_label_2, s.custom_label_3, s.custom_label_4]).toEqual([
      "bebe",
      "p1",
      "n0",
      "z0",
      "m1",
    ]);
    expect(s.google_product_category).toBe("Baby & Toddler > Baby Toys & Activity Equipment");
    expect(uFeedStavku(base({ shopKategorija: "" })).custom_label_0).toBe("ostalo");
  });
});

describe("renderFeedXml", () => {
  it("RSS 2.0 + g: namespace, specijalni znakovi escapeovani", () => {
    const xml = renderFeedXml([uFeedStavku(base({ naziv: 'Kocke & "slova" <3' }))], new Date("2026-12-28T00:00:00Z"));
    expect(xml).toContain('<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">');
    expect(xml).toContain("<g:title>Kocke &amp; &quot;slova&quot; &lt;3</g:title>");
    expect(xml).toContain("<g:id>prod_abc123</g:id>");
    expect(xml).toContain("<g:sale_price>24.00 BAM</g:sale_price>");
    expect(xml.match(/<g:additional_image_link>/g)?.length).toBe(2);
    expect(xml).not.toMatch(/nabavn|marz|marž/i);
  });
});

describe("pomoćne", () => {
  it("apsolutniUrl", () => {
    expect(apsolutniUrl("http://a.com/x.jpg")).toBe("https://a.com/x.jpg");
    expect(apsolutniUrl("data:image/png;base64,AAA")).toBe("");
    expect(apsolutniUrl("")).toBe("");
  });

  it("provjera prijavi nedostatke", () => {
    const p = base({ cijena: null, slika: "", galerija: [], opisi: ["", "", ""], shopKategorija: "" });
    const g = provjeriStavku(p, uFeedStavku(p));
    expect(g.join(" | ")).toMatch(/Nema cijene.*Nema glavne fotografije.*Nema opisa.*Nema kategorije/);
  });

  it("sanitizePostavke prihvata samo očekivana polja", () => {
    expect(sanitizePostavke({ ukljucen: "da", naziv: 5, novo: true, x: 1 })).toEqual({ ...PRAZNE_POSTAVKE, novo: true });
  });
});
