// Parser za "statične" HTML stranice proizvoda koje admin napravi negdje
// drugo (poseban alat/prompt) pa ih ovdje zalijepi/učita kao fajl —
// vidi HtmlImportButton.tsx. Sve ove stranice dijele ISTI kalup (ista
// struktura: #naslov, .intro, .offer, <article><section class="...">),
// pa parsiramo po poznatim klasama umjesto generičkim nagađanjem.
//
// Namjerno BEZ "server-only" — ovo se izvršava U BROWSERU (DOMParser),
// da se velike slike (base64 unutar HTML-a, fajl zna biti i par MB)
// nikad ne šalju na server kao JSON (Vercel funkcija ima ~4.5MB limit
// tijela) — server dobije samo već gotove URL-ove slika.

export interface ParsedMedia {
  /** data: URI ili obična https:// slika/video — HtmlImportButton je uploaduje i zamijeni pravim URL-om. */
  src: string;
  alt?: string;
}

export interface ParsedSection {
  naslov?: string;
  tekst?: string;
  slika?: ParsedMedia;
  video?: ParsedMedia;
  /** Koraci (<ol><li>) ili stavke u kutiji (<ul class="kit">) ili lista pouka (<ul class="lessons">). */
  items?: string[];
  itemsKind?: "koraci" | "kutija" | "lista";
  napomena?: string;
}

export interface ParsedStaticProduct {
  naziv: string;
  metaOpis: string;
  cijena: number | null;
  dostava: number | null;
  hero: ParsedMedia | null;
  galerija: ParsedMedia[];
  intro: string;
  sections: ParsedSection[];
}

function text(el: Element | null): string {
  return (el?.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** Lista <li> teksta, bez unutrašnjeg <svg> markup-a. */
function liTexts(root: Element): string[] {
  return Array.from(root.querySelectorAll("li"))
    .map((li) => {
      const clone = li.cloneNode(true) as Element;
      clone.querySelectorAll("svg").forEach((s) => s.remove());
      return text(clone);
    })
    .filter(Boolean);
}

function mediaFrom(el: Element | null, attr = "src"): ParsedMedia | null {
  if (!el) return null;
  const src = el.getAttribute(attr) ?? "";
  if (!src) return null;
  return { src, alt: el.getAttribute("alt") ?? undefined };
}

export function parseStaticProductHtml(html: string): ParsedStaticProduct {
  const doc = new DOMParser().parseFromString(html, "text/html");

  const naziv = text(doc.querySelector("h1#naslov")) || text(doc.querySelector("title")).split("|")[0].trim();
  const metaOpis = doc.querySelector('meta[name="description"]')?.getAttribute("content")?.trim() ?? "";

  const priceEl = doc.querySelector(".offerprice .price");
  const priceText = priceEl ? text(priceEl) : "";
  const priceMatch = priceText.match(/[\d.,]+/);
  const cijena = priceMatch ? Number(priceMatch[0].replace(",", ".")) : null;

  // ".included" u hero sekciji ponekad nosi NEŠTO DRUGO (npr. "2 flomastera
  // u setu"), ne dostavu — zato se dostava čita iz gornje trake (".notice"),
  // koja je identična na svim ovim stranicama ("Dostava širom BiH 10 KM").
  const shipMatch = text(doc.querySelector(".notice")).match(/Dostava[^\d]*(\d+(?:[.,]\d+)?)/i);
  const dostava = shipMatch ? Number(shipMatch[1].replace(",", ".")) : null;

  const hero = mediaFrom(doc.querySelector("#big img"));
  const galerija = Array.from(doc.querySelectorAll(".thumbs img"))
    .map((img) => mediaFrom(img))
    .filter((m): m is ParsedMedia => !!m);

  const intro = text(doc.querySelector("p.intro"));

  const sections: ParsedSection[] = [];
  doc.querySelectorAll("article > section").forEach((sec) => {
    const cls = sec.className || "";
    // FAQ i zadnja "repeat CTA" sekcija se namjerno preskaču — nisu
    // sadržaj stranice, nego UI koji admin ovdje ne traži (FAQ) ili se
    // već dobija kroz standardni CTA blok šablona (last).
    if (cls.includes("faq") || cls.includes("last")) return;

    const naslov = text(sec.querySelector("h2")) || undefined;
    const paragraphs = Array.from(sec.querySelectorAll(":scope > p, :scope > div > p"))
      .map((p) => text(p))
      .filter(Boolean);
    const tekst = paragraphs.length ? paragraphs.join("\n") : undefined;

    const slika = mediaFrom(sec.querySelector("img.product, img.examples, img[class]:not(.thumbs img)")) ?? undefined;
    const videoEl = sec.querySelector("video");
    const video = videoEl ? mediaFrom(videoEl) ?? undefined : undefined;

    const ol = sec.querySelector("ol");
    const kitList = sec.querySelector("ul.kit");
    const lessonsList = sec.querySelector("ul.lessons");
    const napomena = text(sec.querySelector("aside p")) || undefined;

    let items: string[] | undefined;
    let itemsKind: ParsedSection["itemsKind"];
    if (ol) {
      items = liTexts(ol);
      itemsKind = "koraci";
    } else if (kitList) {
      items = liTexts(kitList);
      itemsKind = "kutija";
    } else if (lessonsList) {
      items = liTexts(lessonsList);
      itemsKind = "lista";
    }

    if (naslov || tekst || slika || video || items?.length) {
      sections.push({ naslov, tekst, slika, video, items, itemsKind, napomena });
    }
  });

  return { naziv, metaOpis, cijena, dostava, hero, galerija, intro, sections };
}
