import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseChatGptImport } from "./chatgptImport";
import { sanitizeHero, sanitizeSections } from "./sanitize";

const primjer = readFileSync(path.join(__dirname, "__fixtures__/chatgpt-primjer.json"), "utf8");

describe("parseChatGptImport", () => {
  it("uvozi kompletan primjer iz CHATGPT_PRODUCT_IMPORT.md", () => {
    const r = parseChatGptImport(primjer);
    if (!r.ok) throw new Error(r.errors.join("\n"));
    const d = r.draft;
    expect(d.naziv).toBe("Montessori putna torbica");
    expect(d.cijena).toBe(39);
    expect(d.staraCijena).toBe(59);
    expect(d.shopKategorija).toBe("edukativno");
    expect(d.hero.naslovLinija1).toBe("Montessori putna torbica za mirno putovanje");
    expect(d.hero.ctaTekst).toBe("PORUČI SADA");
    expect(d.paketi?.map((p) => [p.naziv, p.kolicina, p.cijena, p.istaknut])).toEqual([
      ["1 torbica", 1, 39, true],
      ["2 torbice", 2, 69, false],
    ]);

    const vidljivi = d.sections.filter((s) => !s.hidden).map((s) => s.type);
    expect(vidljivi).toEqual([
      "tekst", "social_proof", "naslov_tekst", "gif", "naslov", "benefiti", "slika_tekst", "koraci",
      "slika", "slika", "isticanja", "video", "u_kutiji", "trust", "divider", "recenzije", "faq",
      "spacer", "cta",
    ]);
    // 1 opšta provjera + glavna hero slika + 3 slike galerije = 5 skrivenih blokova na vrhu
    const skriveni = d.sections.filter((s) => s.hidden);
    expect(skriveni).toHaveLength(5);
    expect(skriveni[0].uputa).toContain("PROVJERI");
    expect(skriveni[1].uputa).toContain("HERO GLAVNA SLIKA");

    const gif = d.sections.find((s) => s.type === "gif")!;
    expect(gif.data.url).toBe("");
    expect(gif.uputa).toContain("Dijete otvara čičak");
    expect(gif.uputa).toContain("Referenca: Toddla");
    const video = d.sections.find((s) => s.type === "video")!;
    expect(video.uputa).toMatch(/^⚠️ PROVJERI: Ako nemaš/);
    const st = d.sections.find((s) => s.type === "slika_tekst")!;
    expect(st.data.layout).toBe("img-left");
    expect(d.sections.find((s) => s.type === "cta")!.data.ctaTekst).toBe("PORUČI TORBICU");
  });

  it("preživi serversku sanitizaciju (prazni url-ovi i upute ostaju)", () => {
    const r = parseChatGptImport(primjer);
    if (!r.ok) throw new Error();
    const san = sanitizeSections(r.draft.sections);
    expect(san).toHaveLength(r.draft.sections.length);
    expect(san.filter((s) => s.uputa).length).toBe(r.draft.sections.filter((s) => s.uputa).length);
    expect(san.find((s) => s.type === "gif")!.uputa).toContain("Referenca");
    expect(sanitizeHero(r.draft.hero).naslovLinija2).toBe("8 aktivnosti u jednoj torbici, za 2–5 godina");
  });

  it("prihvata JSON u ```json ogradi i s tekstom okolo", () => {
    const r = parseChatGptImport("Evo stranice:\n```json\n" + primjer + "\n```\nJavi ako treba još.");
    expect(r.ok).toBe(true);
  });

  it("jasne greške za pogrešan unos", () => {
    const r = parseChatGptImport(
      JSON.stringify({
        hero: {},
        cijena: "besplatno",
        paketi: [{ naziv: "", kolicina: 0 }],
        sekcije: [{ vrsta: "karusel" }, { vrsta: "benefiti", stavke: [] }],
      })
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    const sve = r.errors.join("\n");
    expect(sve).toContain(`"naziv"`);
    expect(sve).toContain(`"hero.naslov"`);
    expect(sve).toContain(`"cijena" mora biti broj`);
    expect(sve).toContain("Paket 1");
    expect(sve).toContain("Sekcija 1 („karusel“): nepoznata vrsta");
    expect(sve).toContain(`Sekcija 2 („benefiti“): nedostaje "stavke"`);
  });

  it("pokvaren JSON daje razumljivu poruku", () => {
    const r = parseChatGptImport('{ "naziv": "x", ');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toContain("nije ispravan JSON");
  });

  it("bez cijene i bez opisa slike — uvozi uz upozorenja", () => {
    const r = parseChatGptImport(
      JSON.stringify({ naziv: "X", hero: { naslov: "Y" }, sekcije: [{ vrsta: "slika" }] })
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.draft.cijena).toBeNull();
    expect(r.draft.paketi).toBeNull();
    expect(r.upozorenja.join("\n")).toContain("Cijena nije navedena");
    expect(r.upozorenja.join("\n")).toContain("nema opisa kadra");
  });
});
