import "server-only";

import type { Block, Hero } from "./types";
import type { ParsedStaticProduct } from "./htmlImportParse";
import { createProduct, updateProduct } from "./repo";
import { sablonHero } from "./sabloni";

let n = 0;
function blockId(kljuc: string): string {
  n += 1;
  return `blk_html_${kljuc}_${n}`;
}

/**
 * Pretvori već parsirani + već uploadovani sadržaj (vidi htmlImportParse.ts
 * i HtmlImportButton.tsx — slike/videi ovdje su PRAVI URL-ovi, ne base64)
 * u Hero + Block[] i upiše u bazu kao nacrt. NIKAD se ne objavljuje ovdje
 * — admin pregleda u editoru i sam klikne "Objavi".
 */
export async function createProductFromHtml(parsed: ParsedStaticProduct): Promise<string> {
  const product = await createProduct({ naziv: parsed.naziv || "Novi proizvod" });

  const hero: Hero = {
    ...sablonHero(parsed.naziv || product.naziv),
    slika: parsed.hero?.src ?? "",
    alt: parsed.hero?.alt ?? parsed.naziv,
    galerija: parsed.galerija
      .filter((g) => g.src && g.src !== parsed.hero?.src)
      .map((g) => ({ url: g.src, alt: g.alt ?? "" })),
  };

  const sections: Block[] = [];

  if (parsed.intro) {
    sections.push({
      id: blockId("intro"),
      type: "tekst",
      data: { tekst: parsed.intro, bold: true, align: "center" },
    });
  }

  for (const sec of parsed.sections) {
    // Lista-blokovi (koraci/kutija/lista) nose SVOJ naslov — da se ne
    // ponavlja dvaput, naslov ide u naslov_tekst blok samo kad sekcija
    // NEMA listu (naslov liste se upisuje niže, uz samu listu).
    if (!sec.items?.length && (sec.naslov || sec.tekst)) {
      sections.push({
        id: blockId("naslov_tekst"),
        type: "naslov_tekst",
        data: { naslov: sec.naslov ?? "", tekst: sec.tekst ?? "", bold: true, align: "center" },
      });
    } else if (sec.items?.length && sec.tekst) {
      sections.push({
        id: blockId("tekst"),
        type: "tekst",
        data: { tekst: sec.tekst, bold: false, align: "center" },
      });
    }
    if (sec.slika?.src) {
      sections.push({
        id: blockId("slika"),
        type: "slika",
        data: { url: sec.slika.src, alt: sec.slika.alt ?? "", radius: true, fullWidth: false, caption: "" },
      });
    }
    if (sec.video?.src) {
      sections.push({
        id: blockId("video"),
        type: "video",
        data: { url: sec.video.src, controls: true, muted: true, loop: true, autoplay: false },
      });
    }
    if (sec.items?.length) {
      const type = sec.itemsKind === "kutija" ? "u_kutiji" : sec.itemsKind === "lista" ? "benefiti" : "koraci";
      sections.push({
        id: blockId(type),
        type,
        data: { naslov: sec.naslov ?? "", items: sec.items, ...(sec.napomena ? { napomena: sec.napomena } : {}) },
      });
    }
  }

  await updateProduct(product.id, {
    hero,
    sections,
    cijena: parsed.cijena,
    seo: parsed.metaOpis ? { description: parsed.metaOpis } : undefined,
  });

  return product.id;
}
