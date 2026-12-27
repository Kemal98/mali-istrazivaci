import type { Block, BlockType, Hero, Product, ProductBundle, SlikaTekstLayout } from "./types";
import { sablonHero } from "./sabloni";

// "Uvezi iz ChatGPT-a": admin zalijepi JSON koji je ChatGPT napravio po
// formatu iz CHATGPT_PRODUCT_IMPORT.md, a ovdje se on provjeri i pretvori
// u nacrt proizvoda (Hero + Block[] + paketi). Bez baze i bez "server-only"
// — da se može testirati; upis radi ruta /api/admin/products/chatgpt-import.
//
// Mjesta za slike/GIF/video postaju obični slika/gif/video blokovi s praznim
// url-om, a opis kadra ide u `uputa` (vidi se samo u editoru, nikad kupcu).

export const VRSTE = [
  "naslov",
  "tekst",
  "naslov_tekst",
  "slika",
  "gif",
  "video",
  "slika_tekst",
  "galerija",
  "benefiti",
  "koraci",
  "u_kutiji",
  "isticanja",
  "trust",
  "cta",
  "recenzije",
  "social_proof",
  "faq",
  "divider",
  "spacer",
] as const;

const SHOP_KATEGORIJE = ["bebe", "djevojcice", "djecaci", "edukativno", "kreativno"] as const;

const RASPORED: Record<string, SlikaTekstLayout> = {
  "slika-gore": "img-top",
  "tekst-gore": "text-top",
  "slika-lijevo": "img-left",
  "slika-desno": "img-right",
  "img-top": "img-top",
  "text-top": "text-top",
  "img-left": "img-left",
  "img-right": "img-right",
};

export interface ChatGptDraft {
  naziv: string;
  kategorija: string;
  shopKategorija: Product["shopKategorija"];
  badge: string;
  metaOpis: string;
  cijena: number | null;
  staraCijena: number | null;
  /** null = ChatGPT nije dao pakete → ostaje automatski prijedlog iz updateProduct. */
  paketi: ProductBundle[] | null;
  hero: Hero;
  sections: Block[];
}

export type ChatGptParseResult =
  | { ok: true; draft: ChatGptDraft; upozorenja: string[] }
  | { ok: false; errors: string[] };

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const txt = (v: unknown): string => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
// Liste (benefiti, koraci…) se ne renderuju kroz RichText — ** bi ostale kao doslovne zvjezdice.
const bezBolda = (s: string) => s.replace(/\*\*/g, "");

function broj(v: unknown): number | null | "los" {
  if (v === undefined || v === null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", ".").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) && n >= 0 ? n : "los";
}

/** Izvadi JSON čak i kad ChatGPT doda ```json ograde ili rečenicu prije/poslije. */
function izvadiJson(raw: string): string {
  const s = raw.replace(/^﻿/, "").trim();
  const ograda = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const tijelo = ograda ? ograda[1] : s;
  const a = tijelo.indexOf("{");
  const b = tijelo.lastIndexOf("}");
  return a >= 0 && b > a ? tijelo.slice(a, b + 1) : tijelo;
}

function uputaMedija(vrsta: string, m: Obj, oznaka: string, upozorenja: string[]): string {
  const ime = vrsta === "gif" ? "GIF" : vrsta === "video" ? "VIDEO" : "SLIKA";
  const opis = txt(m.opis);
  const ref = txt(m.referenca);
  if (!opis) upozorenja.push(`${oznaka}: nema opisa kadra — odluči sam šta ide tu.`);
  return [
    `${vrsta === "video" ? "🎬" : "📸"} ${ime}: ${opis || "ChatGPT nije opisao kadar — ubaci po svojoj procjeni."}`,
    ref ? `Referenca: ${ref}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

function stavke(v: unknown): string[] {
  return Array.isArray(v) ? v.map((x) => bezBolda(txt(x))).filter(Boolean) : [];
}

export function parseChatGptImport(raw: string): ChatGptParseResult {
  if (!raw.trim()) return { ok: false, errors: ["Polje je prazno — zalijepi odgovor iz ChatGPT-a."] };

  let root: unknown;
  try {
    root = JSON.parse(izvadiJson(raw));
  } catch (e) {
    return {
      ok: false,
      errors: [
        `Tekst nije ispravan JSON (${e instanceof Error ? e.message : "greška u formatu"}). ` +
          "Provjeri da si kopirao cijeli odgovor, od prve { do zadnje }. Ako je ChatGPT prekinuo odgovor, napiši mu „nastavi“ ili traži da ponovi samo JSON.",
      ],
    };
  }
  if (!isObj(root)) return { ok: false, errors: ["JSON mora biti jedan objekat { … }, ne lista ili tekst."] };

  const errors: string[] = [];
  const upozorenja: string[] = [];
  let n = 0;
  const id = (k: string) => `blk_gpt_${k}_${Date.now().toString(36)}_${++n}`;

  const naziv = txt(root.naziv);
  if (!naziv) errors.push(`Nedostaje "naziv" (naziv proizvoda).`);

  const heroIn = isObj(root.hero) ? root.hero : {};
  if (!isObj(root.hero)) errors.push(`Nedostaje "hero" objekat (glavni naslov, podnaslov…).`);
  const naslov = txt(heroIn.naslov);
  if (isObj(root.hero) && !naslov) errors.push(`Nedostaje "hero.naslov" (glavni prodajni naslov).`);

  const cijena = broj(root.cijena);
  const staraCijena = broj(root.staraCijena);
  if (cijena === "los") errors.push(`"cijena" mora biti broj u KM, npr. 29 (dobio: ${JSON.stringify(root.cijena)}).`);
  if (staraCijena === "los")
    errors.push(`"staraCijena" mora biti broj u KM ili null (dobio: ${JSON.stringify(root.staraCijena)}).`);
  if (cijena === null) upozorenja.push("⚠️ Cijena nije navedena — upiši je ručno prije objave.");
  if (typeof cijena === "number" && typeof staraCijena === "number" && staraCijena <= cijena)
    upozorenja.push(`⚠️ Stara cijena (${staraCijena} KM) nije veća od cijene (${cijena} KM) — provjeri.`);

  let shopKategorija: Product["shopKategorija"] = "";
  const sk = txt(root.shopKategorija).toLowerCase();
  if (sk) {
    if ((SHOP_KATEGORIJE as readonly string[]).includes(sk)) shopKategorija = sk as Product["shopKategorija"];
    else upozorenja.push(`"shopKategorija" "${sk}" ne postoji (dozvoljeno: ${SHOP_KATEGORIJE.join(", ")}) — ostavljeno prazno.`);
  }

  // ---- paketi ----
  let paketi: ProductBundle[] | null = null;
  if (root.paketi !== undefined && root.paketi !== null) {
    if (!Array.isArray(root.paketi)) errors.push(`"paketi" mora biti lista [ … ].`);
    else if (root.paketi.length) {
      paketi = [];
      root.paketi.forEach((p, i) => {
        const o = isObj(p) ? p : {};
        const oz = `Paket ${i + 1}`;
        const pNaziv = txt(o.naziv);
        const kolicina = broj(o.kolicina);
        const pCijena = broj(o.cijena);
        const pStara = broj(o.staraCijena);
        if (!pNaziv) errors.push(`${oz}: nedostaje "naziv" (npr. "2 komada").`);
        if (typeof kolicina !== "number" || kolicina < 1 || !Number.isInteger(kolicina))
          errors.push(`${oz}: "kolicina" mora biti cijeli broj 1 ili veći.`);
        if (typeof pCijena !== "number") errors.push(`${oz}: "cijena" mora biti broj u KM.`);
        if (pStara === "los") errors.push(`${oz}: "staraCijena" mora biti broj ili null.`);
        paketi!.push({
          id: `pkt_${Math.random().toString(36).slice(2, 10)}`,
          naziv: pNaziv,
          kolicina: typeof kolicina === "number" ? kolicina : 1,
          cijena: typeof pCijena === "number" ? pCijena : 0,
          staraCijena: typeof pStara === "number" ? pStara : null,
          oznaka: txt(o.oznaka).toUpperCase(),
          istaknut: o.istaknut === true,
          bonusSlika: "",
        });
      });
      const istaknuti = paketi.filter((p) => p.istaknut).length;
      if (istaknuti !== 1) {
        paketi.forEach((p, i) => (p.istaknut = i === 0));
        if (istaknuti > 1) upozorenja.push("Više paketa je označeno kao istaknut — ostavljen samo prvi.");
      }
      if (cijena === null) upozorenja.push("⚠️ Paketi su navedeni, ali osnovna cijena nije — upiši je ručno.");
      upozorenja.push("Paketi su upisani, ali UGAŠENI — pregledaj ih u tabu Paketi i uključi.");
    }
  }

  // ---- sekcije ----
  const sections: Block[] = [];
  if (!Array.isArray(root.sekcije) || root.sekcije.length === 0) {
    errors.push(`Nedostaje "sekcije" — lista sekcija stranice, redom kako idu odozgo prema dole.`);
  } else {
    root.sekcije.forEach((s, i) => {
      const o = isObj(s) ? s : {};
      const vrsta = txt(o.vrsta).toLowerCase();
      const oz = `Sekcija ${i + 1}${vrsta ? ` („${vrsta}“)` : ""}`;
      if (!(VRSTE as readonly string[]).includes(vrsta)) {
        errors.push(
          vrsta
            ? `${oz}: nepoznata vrsta. Dozvoljeno: ${VRSTE.join(", ")}.`
            : `${oz}: nedostaje "vrsta".`
        );
        return;
      }
      const provjeri = txt(o.provjeri);
      const push = (type: BlockType, data: Obj, uputa = "") => {
        const u = [provjeri ? `⚠️ PROVJERI: ${provjeri}` : "", uputa].filter(Boolean).join(" · ");
        sections.push({ id: id(type), type, data, ...(u ? { uputa: u.slice(0, 400) } : {}) });
      };
      if (provjeri) upozorenja.push(`${oz}: ⚠️ ${provjeri}`);
      const bold = typeof o.bold === "boolean" ? o.bold : undefined;
      const prazno = (polje: string) => errors.push(`${oz}: nedostaje "${polje}".`);

      switch (vrsta) {
        case "naslov": {
          const t = txt(o.tekst) || txt(o.naslov);
          if (!t) prazno("tekst");
          const vel = txt(o.velicina).toUpperCase();
          push("naslov", { tekst: t, velicina: ["S", "M", "L", "XL"].includes(vel) ? vel : "L", bold: bold ?? true, align: "center" });
          break;
        }
        case "tekst": {
          const t = txt(o.tekst);
          if (!t) prazno("tekst");
          push("tekst", { tekst: t, bold: bold ?? false, align: "center" });
          break;
        }
        case "naslov_tekst": {
          const nasl = txt(o.naslov);
          const t = txt(o.tekst);
          if (!nasl && !t) prazno("naslov ili tekst");
          push("naslov_tekst", { naslov: nasl, tekst: t, bold: bold ?? true, align: "center" });
          break;
        }
        case "slika":
        case "gif":
          push(vrsta, { url: "", alt: txt(o.alt), radius: true, fullWidth: false, caption: txt(o.potpis) }, uputaMedija(vrsta, o, oz, upozorenja));
          break;
        case "video":
          push("video", { url: "", autoplay: true, muted: true, loop: true, controls: false }, uputaMedija("video", o, oz, upozorenja));
          break;
        case "slika_tekst": {
          const raspored = txt(o.raspored).toLowerCase();
          if (raspored && !RASPORED[raspored])
            upozorenja.push(`${oz}: raspored "${raspored}" ne postoji — stavljeno "slika-gore".`);
          push(
            "slika_tekst",
            { url: "", alt: txt(o.alt), naslov: txt(o.naslov), tekst: txt(o.tekst), layout: RASPORED[raspored] ?? "img-top", radius: true },
            uputaMedija("slika", o, oz, upozorenja)
          );
          break;
        }
        case "galerija": {
          // Galerija-blok briše prazne slike pri snimanju, pa svaka slika
          // postaje svoj "slika" blok sa svojim opisom.
          const items = Array.isArray(o.stavke) ? o.stavke : [];
          if (!items.length) prazno("stavke");
          items.forEach((it, j) =>
            push("slika", { url: "", alt: "", radius: true, fullWidth: false, caption: "" }, uputaMedija("slika", isObj(it) ? it : { opis: txt(it) }, `${oz}, slika ${j + 1}`, upozorenja))
          );
          break;
        }
        case "benefiti":
        case "koraci": {
          const it = stavke(o.stavke);
          if (!it.length) prazno("stavke");
          push(vrsta, { naslov: bezBolda(txt(o.naslov)), items: it });
          break;
        }
        case "u_kutiji": {
          const it = stavke(o.stavke);
          if (!it.length) prazno("stavke");
          push("u_kutiji", { naslov: bezBolda(txt(o.naslov)) || "Šta stiže u tvojoj kutiji?", items: it, napomena: bezBolda(txt(o.napomena)) });
          break;
        }
        case "isticanja": {
          const items = (Array.isArray(o.stavke) ? o.stavke : [])
            .map((x) => (isObj(x) ? { naslov: bezBolda(txt(x.naslov)), tekst: txt(x.tekst) } : { naslov: "", tekst: txt(x) }))
            .filter((x) => x.naslov || x.tekst);
          if (!items.length) prazno("stavke");
          push("isticanja", { naslov: bezBolda(txt(o.naslov)), items });
          break;
        }
        case "trust":
          push("trust", {
            naslov: bezBolda(txt(o.naslov)) || "100% SIGURNA KUPOVINA",
            items: stavke(o.stavke).length ? stavke(o.stavke) : ["Plaćanje pouzećem", "Dostava širom BiH"],
            badge: txt(o.oznaka) || "🛡️ 14 dana garancije za povrat",
          });
          break;
        case "cta":
          push("cta", {
            naslov: bezBolda(txt(o.naslov)) || "Poruči ODMAH",
            opis: bezBolda(txt(o.tekst)),
            ctaTekst: bezBolda(txt(o.dugme)).toUpperCase() || "PORUČI SADA",
          });
          break;
        case "recenzije":
          push(
            "recenzije",
            { naslov: bezBolda(txt(o.naslov)) || "Roditelji koji su već kupili kod nas ♥️", prikaziOcjenu: true, ratingVrijednost: "", ratingBrojOcjena: "" },
            "Recenzije se dodaju u tabu Recenzije — samo stvarne. Dok ih nema, sakrij ovaj blok (oko)."
          );
          break;
        case "social_proof": {
          const l1 = bezBolda(txt(o.tekst) || txt(o.linija1));
          if (!l1) prazno("tekst");
          push("social_proof", { linija1: l1, zvjezdice: "⭐️⭐️⭐️⭐️⭐️", linija2: bezBolda(txt(o.linija2)) }, "⚠️ PROVJERI: broj kupaca/ocjena mora biti stvaran.");
          break;
        }
        case "faq": {
          const items = (Array.isArray(o.stavke) ? o.stavke : [])
            .map((x) => (isObj(x) ? { pitanje: bezBolda(txt(x.pitanje)), odgovor: txt(x.odgovor) } : null))
            .filter((x): x is { pitanje: string; odgovor: string } => Boolean(x?.pitanje));
          if (!items.length) prazno("stavke (pitanje + odgovor)");
          push("faq", { naslov: bezBolda(txt(o.naslov)) || "Česta pitanja", items });
          break;
        }
        case "divider":
          push("divider", {});
          break;
        case "spacer": {
          const vel = txt(o.velicina).toUpperCase();
          push("spacer", { size: ["S", "M", "L"].includes(vel) ? vel : "M" });
          break;
        }
      }
    });
  }

  if (errors.length) return { ok: false, errors };

  // ---- hero ----
  const hero: Hero = {
    ...sablonHero(naziv),
    naslovLinija1: naslov,
    naslovLinija2: txt(heroIn.podnaslov),
    ctaTekst: txt(heroIn.dugme).toUpperCase() || "PORUČI SADA",
    stickyCtaTekst: txt(heroIn.dugmeDolje).slice(0, 40),
    oskudicaPoruke: [],
    varijante: [],
  };

  // Hero slike se ne mogu ostaviti kao prazna mjesta (prazne se brišu pri
  // snimanju), pa njihovi opisi idu u SAKRIVEN blok na vrhu — vidi ga samo
  // admin u editoru, kupac nikad (sakriveni blokovi se ne renderuju).
  const heroSpisak: string[] = [];
  if (isObj(heroIn.glavnaSlika))
    heroSpisak.push(uputaMedija("slika", heroIn.glavnaSlika, "Hero glavna slika", upozorenja).replace("📸 SLIKA:", "📸 HERO GLAVNA SLIKA:"));
  if (Array.isArray(heroIn.galerija))
    heroIn.galerija.forEach((g, i) =>
      heroSpisak.push(
        uputaMedija("slika", isObj(g) ? g : { opis: txt(g) }, `Hero galerija ${i + 1}`, upozorenja).replace("📸 SLIKA:", `📸 HERO GALERIJA ${i + 1}:`)
      )
    );
  sections.unshift(
    ...heroSpisak.map((h) => ({
      id: id("hero_uputa"),
      type: "divider" as const,
      hidden: true,
      data: {},
      uputa: `${h} — dodaj u tabu Hero, pa obriši ovaj skriveni blok.`.slice(0, 400),
    }))
  );
  if (heroSpisak.length) upozorenja.push(...heroSpisak.map((h) => `Hero: ${h}`));

  const opstaProvjera = stavke(root.provjeri);
  sections.unshift(
    ...opstaProvjera.map((p) => ({
      id: id("provjeri"),
      type: "divider" as const,
      hidden: true,
      data: {},
      uputa: `⚠️ PROVJERI: ${p} — kad provjeriš, obriši ovaj skriveni blok.`.slice(0, 400),
    }))
  );
  upozorenja.unshift(...opstaProvjera.map((p) => `⚠️ PROVJERI: ${p}`));

  const metaOpis = txt(root.metaOpis);
  return {
    ok: true,
    upozorenja,
    draft: {
      naziv,
      kategorija: txt(root.kategorija),
      shopKategorija,
      badge: txt(root.badge).toUpperCase().slice(0, 30),
      metaOpis,
      cijena: typeof cijena === "number" ? cijena : null,
      staraCijena: typeof staraCijena === "number" ? staraCijena : null,
      paketi,
      hero,
      sections,
    },
  };
}
