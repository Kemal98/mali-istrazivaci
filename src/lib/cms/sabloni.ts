import type { Block, BlockType, Hero } from "./types";

// Šabloni proizvod-stranica po vrsti proizvoda (Product Page Playbook,
// septembar 2026) + "Popuni stranicu": tekst koji vrati Claude u fiksnom
// formatu se rasporedi u blokove po njihovoj `uloga`.
//
// Bez alias importa i bez runtime ovisnosti — koristi ga i admin (browser) i
// skripta za upis šablona u bazu (scripts/seed-sabloni.mts).

type Uloga =
  | "ishod"
  | "problem"
  | "zasto_ne"
  | "koraci"
  | "koristi"
  | "sigurnost"
  | "raste"
  | "u_kutiji"
  | "sekcija_naslov"
  | "sekcija_tekst"
  | "specs_naslov"
  | "specs"
  | "opis_naslov_tekst"
  | "opis_samo_tekst";

/**
 * Proizvodi napravljeni RUČNO ili UVOZOM (npr. iz HTML-a) nemaju `uloga` na
 * blokovima — "Popuni iz Claude-a" je za njih ranije potpuno nestajao (nije
 * imao gdje rasporediti tekst). Umjesto da admin mora proizvod ponovo
 * napraviti kroz šablon, ovdje se za NAJČEŠĆE tipove blokova "uloga"
 * pogodi iz samog tipa bloka — isti oblik podataka (items/naslov/tekst),
 * samo bez prethodno ručno postavljene oznake.
 */
export function effectiveUloga(b: Block): Uloga | undefined {
  if (b.uloga) return b.uloga as Uloga;
  switch (b.type) {
    case "koraci":
      return "koraci";
    case "u_kutiji":
      return "u_kutiji";
    case "benefiti":
      return "koristi";
    case "naslov_tekst":
      return "opis_naslov_tekst";
    case "tekst":
      return "opis_samo_tekst";
    default:
      return undefined;
  }
}

/** Da li "Popuni iz Claude-a" uopšte ima šta popuniti na ovoj stranici. */
export function imaSadrzajZaPopuniti(sections: Block[]): boolean {
  return sections.some((s) => effectiveUloga(s) || s.type === "faq");
}

interface SablonBlok {
  type: BlockType;
  uloga?: Uloga;
  uputa: string;
  data: Record<string, unknown>;
  razmakIspod?: Block["razmakIspod"];
}

export interface SablonDef {
  kljuc: "kratki" | "bebe" | "igracka" | "impulsni" | "problem";
  naziv: string;
  galerijaUputa: string;
  blokovi: SablonBlok[];
}

const RECENZIJE: SablonBlok = {
  type: "recenzije",
  uputa:
    "Recenzije se dodaju u tabu Recenzije. Samo stvarne — dok ih nema, sakrij ovaj blok (oko).",
  data: {
    naslov: "Roditelji koji su već kupili kod nas ♥️",
    prikaziOcjenu: true,
    ratingVrijednost: "",
    ratingBrojOcjena: "",
  },
};

const ZAVRSNI_CTA: SablonBlok = {
  type: "cta",
  uputa: "Završno dugme — kupac koji je sve pročitao naručuje bez vraćanja na vrh.",
  data: { naslov: "Poruči ODMAH", opis: "Plaćaš tek kad paket stigne.", ctaTekst: "PORUČI SADA" },
};

const U_KUTIJI: SablonBlok = {
  type: "u_kutiji",
  uloga: "u_kutiji",
  uputa:
    "Tačno šta dobija (komadi, dijelovi). U napomenu: šta NIJE uključeno (npr. baterije) i upozorenja (sitni dijelovi, magneti).",
  data: { naslov: "Šta stiže u tvojoj kutiji?", items: ["", ""], napomena: "" },
};

/* "Kratki naslovi + slike" — po uzoru na igralica.com / zabavaonica.com:
 * sve centrirano, naslov sekcije VELIKIM SLOVIMA (bold, iste veličine kao
 * tekst), ispod 2–3 vrlo kratka reda, pa odmah slika/GIF. Ponavlja se. */
const SEKCIJA_NASLOV = (uputa: string): SablonBlok => ({
  type: "naslov",
  uloga: "sekcija_naslov",
  uputa,
  data: { tekst: "", velicina: "S", bold: true, align: "center" },
  razmakIspod: "none",
});

const SEKCIJA_TEKST: SablonBlok = {
  type: "tekst",
  uloga: "sekcija_tekst",
  uputa: "2–3 vrlo kratka reda, svaki u svom redu (Enter). Važnu riječ podebljaj sa **riječ**.",
  data: { tekst: "", bold: false, align: "center" },
  razmakIspod: "s",
};

const SEKCIJA_SLIKA = (type: "slika" | "gif", uputa: string): SablonBlok => ({
  type,
  uputa,
  data: { url: "", alt: "", radius: true, fullWidth: false, caption: "" },
});

const KRATKI: SablonDef = {
  kljuc: "kratki",
  naziv: "Kratki naslovi + slike (stil igralica / zabavaonica)",
  galerijaUputa:
    "Hero galerija 5–7 slika: 1) dijete koristi proizvod, 2) proizvod izbliza, 3) u ruci — vidi se veličina, 4) šta je u paketu. Ispod svakog naslova u stranici ide JEDNA slika ili GIF.",
  blokovi: [
    SEKCIJA_NASLOV("Naslov 1 VELIKIM SLOVIMA — glavna emocija/ishod, npr. „NEKA MAŠTA VAŠEG DJETETA POSTANE STVARNOST!“"),
    SEKCIJA_TEKST,
    SEKCIJA_SLIKA("slika", "Slika: dijete koristi proizvod (glavna, najljepša slika)."),
    SEKCIJA_NASLOV("Naslov 2 VELIKIM SLOVIMA — kako se igra / šta radi."),
    SEKCIJA_TEKST,
    SEKCIJA_SLIKA("gif", "GIF: proizvod u akciji (3–5 sekundi)."),
    SEKCIJA_NASLOV("Naslov 3 VELIKIM SLOVIMA — šta dijete razvija/uči."),
    SEKCIJA_TEKST,
    SEKCIJA_SLIKA("slika", "Slika: detalj proizvoda ili dijete u igri."),
    {
      type: "naslov",
      uloga: "specs_naslov",
      uputa: "Naslov iznad osnovnih podataka VELIKIM SLOVIMA.",
      data: { tekst: "", velicina: "S", bold: true, align: "center" },
      razmakIspod: "none",
    },
    {
      type: "tekst",
      uloga: "specs",
      uputa: "Osnovni podaci, jedan po redu: „→ Uzrast: **3+ godine**“ (uzrast, materijal, dimenzije, baterije/punjenje).",
      data: { tekst: "", bold: false, align: "center" },
      razmakIspod: "s",
    },
    SEKCIJA_NASLOV("Naslov 4 VELIKIM SLOVIMA — poklon, npr. „SAVRŠENO ZA POKLON“."),
    SEKCIJA_TEKST,
    SEKCIJA_SLIKA("slika", "Slika: proizvod u kutiji / kao poklon."),
    U_KUTIJI,
    {
      type: "trust",
      uputa: "Sigurna kupovina — provjeri da tekst odgovara (pouzeće, dostava, povrat).",
      data: {
        naslov: "100% SIGURNA KUPOVINA",
        items: ["Plaćanje pouzećem", "Dostava širom BiH"],
        badge: "🛡️ 14 dana garancije za povrat",
      },
    },
    RECENZIJE,
    ZAVRSNI_CTA,
  ],
};

export const SABLONI: SablonDef[] = [
  KRATKI,
  {
    kljuc: "bebe",
    naziv: "Za bebe (sigurnost, materijal, pranje)",
    galerijaUputa:
      "Hero galerija 6–8 slika: 1) beba/roditelj koristi proizvod (sigurna pozicija), 2) GIF kako radi, 3) u ruci — vidi se veličina, 4) detalj materijala, 5) šta je u paketu. Bez slika s kineskim tekstom.",
    blokovi: [
      {
        type: "naslov_tekst",
        uloga: "problem",
        uputa:
          "Problem roditelja: 2–3 rečenice konkretne situacije iz života + 1 rečenica kako proizvod to mijenja. Bez zastrašivanja i medicinskih tvrdnji.",
        data: { naslov: "", tekst: "", bold: true, align: "center" },
      },
      {
        type: "gif",
        uputa: "GIF ili slika: proizvod u upotrebi s bebom (sigurna pozicija).",
        data: { url: "", alt: "", radius: true, fullWidth: false, caption: "" },
      },
      {
        type: "koraci",
        uloga: "koraci",
        uputa: "Kako se koristi i čisti — 3 kratka koraka.",
        data: { naslov: "Kako se koristi", items: ["", "", ""] },
      },
      {
        type: "benefiti",
        uloga: "koristi",
        uputa:
          "3–5 koristi, prosta lista sa kvačicom. Svaka: kratka rečenica sa konkretnim detaljem (mjera/materijal/broj). Jedna neka bude o sigurnosti.",
        data: { naslov: "", items: ["", "", "", ""] },
      },
      {
        type: "benefiti",
        uloga: "sigurnost",
        uputa:
          "Sigurnost i materijali kao činjenice: materijal, bez BPA (samo ako je tačno), uzrast, pranje/čišćenje.",
        data: { naslov: "Sigurnost i materijali", items: ["", "", ""] },
      },
      U_KUTIJI,
      RECENZIJE,
      ZAVRSNI_CTA,
    ],
  },
  {
    kljuc: "igracka",
    naziv: "Dječija igračka (uzrast, kako se igra, poklon)",
    galerijaUputa:
      "Hero galerija 6–8 slika: 1) dijete se igra, 2) GIF igre, 3) dijete drži proizvod — vidi se veličina, 4) detalj, 5) šta je u kutiji. Uzrast napiši u naslov.",
    blokovi: [
      {
        type: "tekst",
        uloga: "ishod",
        uputa: "Kako se igra u JEDNOJ rečenici — ista poruka kao u oglasu.",
        data: { tekst: "", bold: true, align: "center" },
      },
      {
        type: "gif",
        uputa: "GIF: dijete se igra, vidi se kako radi (3–5 sekundi).",
        data: { url: "", alt: "", radius: true, fullWidth: false, caption: "" },
      },
      {
        type: "koraci",
        uloga: "koraci",
        uputa: "Kako se igra — 3 koraka.",
        data: { naslov: "Kako se igra", items: ["", "", ""] },
      },
      {
        type: "benefiti",
        uloga: "koristi",
        uputa:
          "3–5 koristi, prosta lista sa kvačicom. Pomiješaj: šta dobija dijete (zabava, vještina) i šta dobija roditelj (mir, bez ekrana, bez nereda).",
        data: { naslov: "", items: ["", "", "", ""] },
      },
      {
        type: "benefiti",
        uloga: "raste",
        uputa: "Raste s djetetom: šta radi u kojem uzrastu (npr. „3 god: …“, „5 god: …“).",
        data: { naslov: "Raste s djetetom", items: ["", "", ""] },
      },
      U_KUTIJI,
      RECENZIJE,
      ZAVRSNI_CTA,
    ],
  },
  {
    kljuc: "impulsni",
    naziv: "Impulsni proizvod (15–30 KM, kratka stranica)",
    galerijaUputa:
      "Hero galerija 5–6 slika: 1) proizvod u upotrebi, 2) GIF demonstracija, 3) u ruci — veličina, 4) šta je u paketu. Odluka se donosi u sekundama.",
    blokovi: [
      {
        type: "tekst",
        uloga: "ishod",
        uputa: "Glavni ishod u JEDNOJ rečenici — ista poruka kao u oglasu.",
        data: { tekst: "", bold: true, align: "center" },
      },
      {
        type: "gif",
        uputa: "Jedan GIF: proizvod radi (3–5 sekundi).",
        data: { url: "", alt: "", radius: true, fullWidth: false, caption: "" },
      },
      {
        type: "benefiti",
        uloga: "koristi",
        uputa: "Tačno 3 koristi, prosta lista sa kvačicom, svaka s konkretnim detaljem.",
        data: { naslov: "", items: ["", "", ""] },
      },
      U_KUTIJI,
      RECENZIJE,
      ZAVRSNI_CTA,
    ],
  },
  {
    kljuc: "problem",
    naziv: "Rješava konkretan problem (prije/poslije)",
    galerijaUputa:
      "Hero galerija 6–8 slika: 1) rezultat, 2) prije/poslije, 3) GIF kako radi, 4) u ruci — veličina, 5) šta je u paketu.",
    blokovi: [
      {
        type: "naslov_tekst",
        uloga: "problem",
        uputa:
          "Problem odmah: konkretna scena koju kupac prepoznaje (2–3 rečenice) + kako proizvod to mijenja.",
        data: { naslov: "", tekst: "", bold: true, align: "center" },
      },
      {
        type: "slika",
        uputa: "Slika prije/poslije ili rezultat.",
        data: { url: "", alt: "", radius: true, fullWidth: false, caption: "" },
      },
      {
        type: "naslov_tekst",
        uloga: "zasto_ne",
        uputa:
          "Zašto obična rješenja ne rade (šta je kupac već probao) i šta je ovdje drugačije. Kratko, tačne tvrdnje.",
        data: { naslov: "", tekst: "", bold: true, align: "center" },
      },
      {
        type: "koraci",
        uloga: "koraci",
        uputa: "Kako radi — 3 koraka.",
        data: { naslov: "Kako radi", items: ["", "", ""] },
      },
      {
        type: "benefiti",
        uloga: "koristi",
        uputa: "3–5 koristi, prosta lista sa kvačicom, svaka s mjerom/materijalom/brojem.",
        data: { naslov: "", items: ["", "", "", ""] },
      },
      U_KUTIJI,
      RECENZIJE,
      ZAVRSNI_CTA,
    ],
  },
];

export function sablonHero(naziv: string): Hero {
  return {
    slika: "",
    galerija: [],
    naslovLinija1: "",
    naslovLinija2: "",
    prikaziCijenu: true,
    prikaziBadge: true,
    prikaziRating: false,
    ratingTekst: "",
    ratingVrijednost: "",
    ratingBrojOcjena: "",
    ctaTekst: "PORUČI SADA",
    prikaziCtaPodtekst: false,
    ctaPodtekst: "",
    alt: naziv,
    prikaziPovjerenje: true,
  };
}

export function sablonSekcije(def: SablonDef): Block[] {
  return def.blokovi.map((b, i) => ({
    id: `blk_tpl_${def.kljuc}_${i}`,
    type: b.type,
    hidden: false,
    data: JSON.parse(JSON.stringify(b.data)),
    uputa: b.uputa,
    ...(b.uloga ? { uloga: b.uloga } : {}),
    ...(b.razmakIspod ? { razmakIspod: b.razmakIspod } : {}),
  }));
}

/* ------------------------------ prompt za Claude ------------------------------ */

const ULOGA_FORMAT: Record<Uloga, string> = {
  ishod: "ISHOD: jedna rečenica s glavnim ishodom (šta kupac dobija), do 15 riječi",
  problem:
    "PROBLEM_NASLOV: kratak naslov problema, do 8 riječi\nPROBLEM: 2–3 rečenice konkretne scene iz života roditelja + 1 rečenica kako proizvod to mijenja",
  zasto_ne:
    "ZASTO_NASLOV: kratak naslov, npr. „Zašto makaze nisu rješenje“\nZASTO: 2–3 rečenice zašto uobičajeno rješenje ne radi i šta je ovdje drugačije",
  koraci: "KORAK: jedan korak korištenja, jedna kratka rečenica (napiši tačno 3 reda KORAK)",
  koristi:
    "KORIST: JEDNA kratka rečenica — konkretna korist s detaljem (mjera, materijal, broj), ne duža od 12 riječi (napiši 3–5 redova KORIST)",
  sigurnost:
    "SIGURNOST: jedna činjenica o sigurnosti/materijalu/pranju/uzrastu (3–4 reda; samo ono što piše u izvoru)",
  raste: "RASTE: uzrast: šta dijete radi s proizvodom u tom uzrastu (3 reda)",
  u_kutiji:
    "U_KUTIJI: jedna stavka iz paketa, npr. „1x olovka“ (jedan red po stavci)\nNAPOMENA: šta NIJE uključeno i upozorenja (ako ima), jedna rečenica",
  sekcija_naslov:
    "SEKCIJA_NASLOV: naslov sekcije VELIKIM SLOVIMA, slogan od 4–8 riječi (npr. „DIJETE ĆE ZAVOLJETI UČENJE KROZ ZABAVU“)\nSEKCIJA: 2–3 vrlo kratka reda razdvojena znakom | (svaki red do 8 riječi, red NE počinji crticom)\n(napiši tačno {BROJ_SEKCIJA} para SEKCIJA_NASLOV + SEKCIJA, redom: {TEME_SEKCIJA})",
  sekcija_tekst: "",
  specs_naslov:
    "SPEC_NASLOV: naslov iznad osnovnih podataka VELIKIM SLOVIMA, npr. „UČENJE POSTAJE ZABAVA“\nSPEC: jedan podatak u obliku „Oznaka: vrijednost“, npr. „Uzrast: 3+ godine“ (3–5 redova: uzrast, materijal, dimenzije, baterije/punjenje — samo ono što piše u izvoru)",
  specs: "",
  opis_naslov_tekst:
    "NASLOV_SEKCIJE: kratak naslov te sekcije, do 8 riječi\nTEKST_SEKCIJE: 2–3 rečenice teksta te sekcije\n(napiši tačno {BROJ_OPISA} para NASLOV_SEKCIJE + TEKST_SEKCIJE, istim redom kako sekcije idu na stranici)",
  opis_samo_tekst:
    "SAMO_TEKST: 1–2 rečenice teksta te sekcije, bez naslova (napiši tačno {BROJ_SAMO_TEKST} reda SAMO_TEKST, istim redom kako sekcije idu na stranici)",
};

// Teme sekcija za šablon "kratki", redom kako idu na stranici.
const TEME_SEKCIJA = [
  "1) glavna emocija/ishod za dijete i roditelja",
  "2) kako se igra / šta proizvod radi",
  "3) šta dijete razvija i uči",
  "4) poklon (rođendan, praznici)",
];

export function napraviPrompt(sections: Block[]): string {
  const efUloge = sections.map((s) => effectiveUloga(s));
  const uloge = [...new Set(efUloge.filter(Boolean))] as Uloga[];
  const imaFaq = sections.some((s) => s.type === "faq");
  const brojSekcija = sections.filter((s) => s.uloga === "sekcija_naslov").length;
  const brojOpisa = efUloge.filter((u) => u === "opis_naslov_tekst").length;
  const brojSamoTekst = efUloge.filter((u) => u === "opis_samo_tekst").length;
  const linije = [
    "NASLOV: šta je proizvod + za koga (+ uzrast ako je bitan), do 60 znakova",
    "PODNASLOV: (opcionalno) kratko pojašnjenje, do 40 znakova",
    ...uloge
      .map((u) => ULOGA_FORMAT[u])
      .filter(Boolean)
      .map((f) =>
        f
          .replace("{BROJ_SEKCIJA}", String(brojSekcija))
          .replace("{TEME_SEKCIJA}", TEME_SEKCIJA.slice(0, brojSekcija).join(", "))
          .replace("{BROJ_OPISA}", String(brojOpisa))
          .replace("{BROJ_SAMO_TEKST}", String(brojSamoTekst))
      ),
    ...(imaFaq
      ? [
          "PITANJE: pitanje koje kupac stvarno postavlja (uzrast, sigurnost, kako se koristi/čisti) (4–6 pitanja)\nODGOVOR: odgovor na prethodno pitanje, 1–2 rečenice",
        ]
      : []),
  ];
  return `Pišeš tekst za prodajnu stranicu proizvoda u online shopu za roditelje u Bosni i Hercegovini (Mali Istraživači). Kupci dolaze s Facebook/Instagram oglasa, na mobitelu, plaćaju pouzećem.

Proizvod (link ili opis): [OVDJE ZALIJEPI LINK ILI OPIS PROIZVODA]

Pravila:
- Piši na bosanskom jeziku, ijekavica, jednostavno i toplo, kao roditelj roditelju.
- Konkretno: mjere, materijali, brojevi. Bez praznih pridjeva („vrhunski“, „revolucionarni“, „najbolji“).
- Kratke, udarne rečenice — ne duže od dva reda. Jedna misao po rečenici, ne nabrajanje u istoj rečenici.
- Naslovi sekcija (NASLOV, PROBLEM_NASLOV, ZASTO_NASLOV, SEKCIJA_NASLOV) neka budu jaki i konkretni, kao slogan — ne opisna etiketa. Npr. „Kad dijete traži da mu smisliš igru“, ne „Problem roditelja“.
- Test: ako bi rečenica mogla stajati na tuđem proizvodu, prepiši je.
- Ništa ne izmišljaj. Ako podatak (materijal, certifikat, uzrast) nije u izvoru, izostavi ga.
- Bez medicinskih tvrdnji, bez zastrašivanja, bez lažne hitnosti (ne izmišljaj "ostalo je još X komada" ni slične tvrdnje).
- Ne spominji cijenu, dostavu ni povrat — to stranica već prikazuje.

Vrati SAMO redove u ovom formatu, bez ikakvog drugog teksta, bez markdowna, svaki red počinje ključem velikim slovima i dvotačkom:

${linije.join("\n")}`;
}

/* ------------------------------ popuni stranicu ------------------------------ */

export interface PopuniRezultat {
  hero: Hero;
  sections: Block[];
  popunjeno: string[];
  nedostaje: string[];
}

function parsiraj(text: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  let zadnji: { key: string; idx: number } | null = null;
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.replace(/^[\s*\-•>#]+/, "").replace(/\*\*/g, "").trimEnd();
    const m = line.match(/^([A-ZŠĐČĆŽ_]{3,20})\s*:\s*(.*)$/);
    if (m) {
      const key = m[1];
      const arr = out.get(key) ?? [];
      arr.push(m[2].trim());
      out.set(key, arr);
      zadnji = { key, idx: arr.length - 1 };
    } else if (zadnji && line.trim()) {
      const arr = out.get(zadnji.key)!;
      arr[zadnji.idx] = `${arr[zadnji.idx]}\n${line.trim()}`.trim();
    }
  }
  return out;
}

export function popuniStranicu(text: string, hero: Hero, sections: Block[]): PopuniRezultat {
  const v = parsiraj(text);
  const jedan = (k: string) => (v.get(k)?.[0] ?? "").trim();
  const svi = (k: string) => (v.get(k) ?? []).map((x) => x.trim()).filter(Boolean);
  const popunjeno: string[] = [];
  const nedostaje: string[] = [];

  const noviHero = { ...hero };
  if (jedan("NASLOV")) {
    noviHero.naslovLinija1 = jedan("NASLOV");
    popunjeno.push("naslov");
  } else nedostaje.push("naslov");
  if (jedan("PODNASLOV")) noviHero.naslovLinija2 = jedan("PODNASLOV");

  // Šablon "kratki" ima više parova SEKCIJA_NASLOV/SEKCIJA — i-ti blok
  // uzima i-ti red tog ključa.
  const sekNaslovi = svi("SEKCIJA_NASLOV");
  const sekTekstovi = svi("SEKCIJA");
  let iSekNaslov = 0;
  let iSekTekst = 0;

  // Isto, za generičke blokove bez "uloge" (ručno napravljeni/uvezeni
  // proizvodi) — vidi effectiveUloga().
  const opisNaslovi = svi("NASLOV_SEKCIJE");
  const opisTekstovi = svi("TEKST_SEKCIJE");
  let iOpis = 0;
  const samoTekstovi = svi("SAMO_TEKST");
  let iSamoTekst = 0;
  // Redovi razdvojeni "|" (ili Enterom) → svaki u svom redu. Vodeća crtica
  // se skida jer bi je RichText pretvorio u bullet listu.
  const redovi = (t: string) =>
    t
      .split(/\||\n/)
      .map((r) => r.trim().replace(/^[-•–]\s*/, ""))
      .filter(Boolean)
      .join("\n");

  const noveSekcije = sections.map((b) => {
    const d = { ...b.data };
    const oznaci = (ok: boolean, ime: string) => (ok ? popunjeno : nedostaje).push(ime);
    switch (effectiveUloga(b)) {
      case "opis_naslov_tekst": {
        const n = iOpis++;
        const naslov = (opisNaslovi[n] ?? "").trim();
        const tekst = (opisTekstovi[n] ?? "").trim();
        if (naslov) d.naslov = naslov;
        if (tekst) d.tekst = tekst;
        oznaci(Boolean(naslov || tekst), `tekst sekcije "${String(b.data.naslov ?? n + 1)}"`);
        break;
      }
      case "opis_samo_tekst": {
        const n = iSamoTekst++;
        const t = (samoTekstovi[n] ?? "").trim();
        if (t) d.tekst = t;
        oznaci(Boolean(t), `tekst sekcije ${n + 1}`);
        break;
      }
      case "ishod":
        if (jedan("ISHOD")) d.tekst = jedan("ISHOD");
        oznaci(Boolean(jedan("ISHOD")), "rečenica ishoda");
        break;
      case "problem":
        if (jedan("PROBLEM_NASLOV")) d.naslov = jedan("PROBLEM_NASLOV");
        if (jedan("PROBLEM")) d.tekst = jedan("PROBLEM");
        oznaci(Boolean(jedan("PROBLEM")), "problem");
        break;
      case "zasto_ne":
        if (jedan("ZASTO_NASLOV")) d.naslov = jedan("ZASTO_NASLOV");
        if (jedan("ZASTO")) d.tekst = jedan("ZASTO");
        oznaci(Boolean(jedan("ZASTO")), "zašto obična rješenja ne rade");
        break;
      case "koraci":
        if (svi("KORAK").length) d.items = svi("KORAK");
        oznaci(svi("KORAK").length > 0, "koraci");
        break;
      case "sigurnost":
        if (svi("SIGURNOST").length) d.items = svi("SIGURNOST");
        oznaci(svi("SIGURNOST").length > 0, "sigurnost i materijali");
        break;
      case "raste":
        if (svi("RASTE").length) d.items = svi("RASTE");
        oznaci(svi("RASTE").length > 0, "raste s djetetom");
        break;
      case "u_kutiji":
        if (svi("U_KUTIJI").length) d.items = svi("U_KUTIJI");
        if (jedan("NAPOMENA")) d.napomena = jedan("NAPOMENA");
        oznaci(svi("U_KUTIJI").length > 0, "šta je u kutiji");
        break;
      case "koristi":
        // Blok tip je "benefiti" (prosta lista sa kvačicom, bez slike/kutije).
        if (svi("KORIST").length) d.items = svi("KORIST");
        oznaci(svi("KORIST").length > 0, "koristi");
        break;
      case "sekcija_naslov": {
        const n = iSekNaslov++;
        const t = (sekNaslovi[n] ?? "").toUpperCase();
        if (t) d.tekst = t;
        oznaci(Boolean(t), `naslov sekcije ${n + 1}`);
        break;
      }
      case "sekcija_tekst": {
        const n = iSekTekst++;
        const t = redovi(sekTekstovi[n] ?? "");
        if (t) d.tekst = t;
        oznaci(Boolean(t), `tekst sekcije ${n + 1}`);
        break;
      }
      case "specs_naslov":
        if (jedan("SPEC_NASLOV")) d.tekst = jedan("SPEC_NASLOV").toUpperCase();
        oznaci(Boolean(jedan("SPEC_NASLOV")), "naslov osnovnih podataka");
        break;
      case "specs": {
        // "Uzrast: 3+ godine" → "→ Uzrast: **3+ godine**"
        const spec = svi("SPEC").map((r) => {
          const m = r.replace(/^[→\-•–\s]+/, "").match(/^([^:]{1,30}):\s*(.+)$/);
          return m ? `→ ${m[1].trim()}: **${m[2].replace(/\*\*/g, "").trim()}**` : `→ ${r}`;
        });
        if (spec.length) d.tekst = spec.join("\n");
        oznaci(spec.length > 0, "osnovni podaci");
        break;
      }
    }
    if (b.type === "faq") {
      const p = svi("PITANJE");
      const o = v.get("ODGOVOR") ?? [];
      if (p.length) {
        d.items = p.map((pitanje, i) => ({ pitanje, odgovor: (o[i] ?? "").trim() }));
        popunjeno.push("česta pitanja");
      }
    }
    return { ...b, data: d };
  });

  return { hero: noviHero, sections: noveSekcije, popunjeno, nedostaje };
}
