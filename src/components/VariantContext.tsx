"use client";

import { createContext, useContext, useState, ReactNode } from "react";
import type { ProductVariant } from "@/lib/cms/types";

// Drži izabranu varijantu (npr. "za dječaka"/"za djevojčicu") koju kupac
// bira u CmsCheckout (modal za narudžbu) — ista mehanika kao BundleContext
// za pakete. null = još nije izabrana (ili proizvod nema varijante).
type VariantState = {
  varijanta: ProductVariant | null;
  setVarijanta: (v: ProductVariant) => void;
};

const VariantContext = createContext<VariantState | null>(null);

export function VariantProvider({
  initial,
  children,
}: {
  initial: ProductVariant | null;
  children: ReactNode;
}) {
  const [varijanta, setVarijanta] = useState<ProductVariant | null>(initial);
  return (
    <VariantContext.Provider value={{ varijanta, setVarijanta }}>
      {children}
    </VariantContext.Provider>
  );
}

export function useVariant() {
  const ctx = useContext(VariantContext);
  if (!ctx) throw new Error("useVariant mora biti unutar VariantProvider");
  return ctx;
}
