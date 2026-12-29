"use client";

import { useEffect } from "react";
import { useKorpa } from "@/components/korpa/KorpaContext";

// Dokument je učitan na ovoj adresi → layout.tsx je već poslao PageView.
let pocetnaObradjena = false;
// isti događaj dvaput u ~2 s (dupli mount u React dev modu) se ne šalje opet
let zadnji = { kljuc: "", t: 0 };

/**
 * Posjeta kolekcije (statistika + Meta PageView) i pregled proizvoda.
 *
 * PageView: layout.tsx ga šalje pri učitavanju stranice. Kad kupac dođe
 * na kolekciju klikom unutar sajta (npr. "← Nazad" s proizvoda), stranica
 * se ne učitava ponovo, pa ga ovdje pošaljemo sami — ali ne i kad je ovo
 * baš učitana stranica (bio bi dupli).
 *
 * Statistika broji posjetu jednom po sesiji preglednika po kolekciji, da
 * vraćanje s proizvoda na listu ne napuhuje broj posjeta.
 */
export default function KolekcijaBiljeg({ dogadjaj }: { dogadjaj: "posjeta" | "pregled" }) {
  const { biljezi, preview, kolekcija } = useKorpa();

  useEffect(() => {
    if (preview) return;
    const kljucDogadjaja = `${dogadjaj}|${location.href}`;
    if (zadnji.kljuc === kljucDogadjaja && Date.now() - zadnji.t < 2000) return;
    zadnji = { kljuc: kljucDogadjaja, t: Date.now() };
    if (dogadjaj === "pregled") {
      biljezi("pregled");
      return;
    }
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const ovoJeUcitavanje = !pocetnaObradjena && nav?.name === location.href;
    pocetnaObradjena = true;
    if (!ovoJeUcitavanje && window.fbq) window.fbq("track", "PageView");
    try {
      const kljuc = `mi_kol_posjeta_${kolekcija.slug}`;
      if (sessionStorage.getItem(kljuc)) return;
      sessionStorage.setItem(kljuc, "1");
    } catch {}
    biljezi("posjeta");
  }, [dogadjaj, biljezi, preview, kolekcija.slug]);

  return null;
}
