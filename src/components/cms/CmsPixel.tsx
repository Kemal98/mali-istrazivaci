"use client";

import { useEffect, useRef } from "react";

// ViewContent za CMS proizvode — PixelEvents.tsx zna samo statične rute,
// pa CMS stranica sama prijavi svoj proizvod (tačno ime i cijena).
export default function CmsPixel({
  naziv,
  vrijednost,
  productId = null,
}: {
  naziv: string;
  vrijednost: number | null;
  /** ID proizvoda = ID u Meta katalogu (/api/meta-feed) — po njemu radi Dynamic Product Ads. */
  productId?: string | null;
}) {
  const fired = useRef(false);
  useEffect(() => {
    if (fired.current) return;
    fired.current = true;
    if (typeof window !== "undefined" && window.fbq) {
      window.fbq("track", "ViewContent", {
        content_name: naziv,
        ...(productId
          ? {
              content_ids: [productId],
              content_type: "product",
              contents: [{ id: productId, quantity: 1, item_price: vrijednost ?? 0 }],
            }
          : {}),
        value: vrijednost ?? 0,
        currency: "BAM",
      });
    }
  }, [naziv, vrijednost, productId]);
  return null;
}
