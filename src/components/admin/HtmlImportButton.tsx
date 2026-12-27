"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { parseStaticProductHtml, type ParsedStaticProduct, type ParsedMedia } from "@/lib/cms/htmlImportParse";
import { uploadOne } from "./uploader";

/**
 * "Uvoz iz HTML fajla" — za gotove statične stranice proizvoda (napravljene
 * negdje drugo, pa učitane ovdje kao .html fajl). Sve se radi U BROWSERU:
 * parsiranje (DOMParser) i upload slika/videa (iste rute kao obična
 * biblioteka medija) — serveru stiže samo gotov, mali JSON sa pravim
 * URL-ovima, nikad sirovi HTML sa base64 slikama (fajl zna biti i 5-8 MB,
 * a Vercel funkcija prima tijelo do ~4.5 MB).
 */
export default function HtmlImportButton() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  function dataUriToFile(dataUri: string, name: string): File | null {
    const m = dataUri.match(/^data:([^;]+);base64,(.+)$/);
    if (!m) return null;
    const [, mime, b64] = m;
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const ext = mime.split("/")[1] || "bin";
    return new File([bytes], `${name}.${ext}`, { type: mime });
  }

  async function resolveMedia(
    m: ParsedMedia | undefined,
    name: string
  ): Promise<ParsedMedia | undefined> {
    if (!m?.src) return undefined;
    if (!m.src.startsWith("data:")) return m;
    const file = dataUriToFile(m.src, name);
    if (!file) return undefined;
    const { media, error: uploadErr } = await uploadOne(file, () => {});
    if (uploadErr || !media) throw new Error(uploadErr || `Upload nije uspio (${name}).`);
    return { src: media.url, alt: m.alt };
  }

  async function run(file: File) {
    setBusy(true);
    setError("");
    try {
      setStatus("Čitam stranicu…");
      const html = await file.text();
      const parsed = parseStaticProductHtml(html);

      setStatus("Dodajem slike u biblioteku…");
      const hero = await resolveMedia(parsed.hero ?? undefined, "hero");
      const galerija: ParsedMedia[] = [];
      for (let i = 0; i < parsed.galerija.length; i++) {
        const g = await resolveMedia(parsed.galerija[i], `galerija-${i}`);
        if (g) galerija.push(g);
      }
      const sections = [];
      for (let i = 0; i < parsed.sections.length; i++) {
        const sec = parsed.sections[i];
        const slika = await resolveMedia(sec.slika, `sekcija-${i}-slika`);
        const video = await resolveMedia(sec.video, `sekcija-${i}-video`);
        sections.push({ ...sec, slika, video });
      }

      const resolved: ParsedStaticProduct = { ...parsed, hero: hero ?? null, galerija, sections };

      setStatus("Pravim proizvod…");
      const res = await fetch("/api/admin/products/html-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(resolved),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Greška pri uvozu.");

      router.push(`/admin/products/${data.productId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Uvoz nije uspio.");
      setBusy(false);
      setStatus("");
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".html,text/html"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) run(file);
        }}
      />
      <button
        type="button"
        className="adm-btn"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
      >
        {busy ? status || "Uvozim…" : "📄 UVOZ IZ HTML FAJLA"}
      </button>
      {error ? (
        <div className="adm-note adm-note-err" style={{ marginTop: 8 }}>
          {error}
        </div>
      ) : null}
    </>
  );
}
