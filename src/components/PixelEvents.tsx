"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

// Jedan red po proizvod-stranici — dodavanje nove stranice znači dodati
// jedan red ovdje, ne još jednu ternary granu. "/" namjerno nije ovdje
// (nova početna, mreža proizvoda — nijedan konkretan proizvod se ne
// gleda, pa se ViewContent tamo namjerno ne pali, vidi ispod).
const PRODUCT_PIXEL: { path: string; content_name: string; value: number }[] = [
  { path: "/edukativna-knjiga", content_name: "Interaktivna Montessori knjiga", value: 15 },
  { path: "/blinger-aparat-za-kosu", content_name: "Sparkling Diamond aparat za ukrašavanje kose", value: 24 },
  { path: "/projektor-za-crtanje", content_name: "Projektor za crtanje", value: 26 },
];
const DEFAULT_CONTENT = { content_name: "SAT MIRA set 3u1", value: 29 };

// Rute na kojima SAT MIRA fallback smije pucati. Sve ostalo (početna,
// /admin, i CMS proizvod-stranice) se preskače — CMS stranice same
// prijave svoj ViewContent preko CmsPixel.tsx, sa tačnim imenom i
// cijenom, pa se bez ovoga pucao pogrešan (SAT MIRA) proizvod.
//
// "/hvala" NAMJERNO nije ovdje: to je stranica potvrde narudžbe za SVE
// proizvode, ne SAT MIRA stranica — ovaj fallback bi tu uvijek prijavio
// "SAT MIRA set 3u1" kao ViewContent, čak i kad je kupac naručio nešto
// sasvim drugo (npr. turpiju), pa je Ads Manager pogrešno pokazivao da
// se gleda SAT MIRA.
const DEFAULT_PATHS = ["/sat-mira"];

export default function PixelEvents() {
  const fired = useRef(false);
  const pathname = usePathname();

  useEffect(() => {
    const match = PRODUCT_PIXEL.find((p) => pathname?.startsWith(p.path));
    const isDefaultPath = DEFAULT_PATHS.some((p) => pathname?.startsWith(p));
    const content = match
      ? { content_name: match.content_name, value: match.value }
      : DEFAULT_CONTENT;

    if (window.fbq && (match || isDefaultPath)) {
      window.fbq("track", "ViewContent", { ...content, currency: "BAM" });
    }

    function onClick(e: MouseEvent) {
      const target = (e.target as HTMLElement)?.closest(
        'a[href="#naruci"]'
      );
      // Samo stare ručno pisane stranice (mapa gore + SAT MIRA). CMS
      // stranice šalju svoj InitiateCheckout iz CmsCheckout (s ID-em
      // proizvoda) — ranije je ovdje za njih odlazio "SAT MIRA set 3u1".
      if (!target || fired.current || !window.fbq || !(match || isDefaultPath)) return;
      fired.current = true;
      window.fbq("track", "InitiateCheckout", {
        ...content,
        currency: "BAM",
      });
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [pathname]);

  return null;
}
