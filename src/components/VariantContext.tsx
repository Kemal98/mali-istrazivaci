"use client";

import { createContext, useContext, useState, ReactNode } from "react";
import type { ProductVariant } from "@/lib/cms/types";

// Dijeli izabranu varijantu (npr. "za dječaka"/"za djevojčicu") između
// VariantPicker (u Hero sekciji) i CmsCheckout (modal za narudžbu) —
// ista mehanika kao BundleContext za pakete. null = proizvod nema varijante.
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
