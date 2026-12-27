"use client";

import { useState } from "react";

// Ilustracija LED table (raketa, planeta, zvijezde) s dugmetom
// "Ugasi/Upali svjetlo" — port sa probne statične stranice
// "Magična 3D tabla za crtanje". Prikazuje se ispod story bloka koji ima
// uloga="svjetlo_tabla" (vidi CmsBlocks.tsx → WIDGETI).
const CSS = `
.lb-ill{background:radial-gradient(ellipse at 50% 55%,#27354f,#111832);border-radius:19px;position:relative;padding-bottom:18px;overflow:hidden;margin:18px auto 0;max-width:520px}
.lb-ill.on{background:radial-gradient(ellipse at 50% 25%,#213973,#101634 75%)}
.lb-ill svg.lb-drawing{display:block;width:100%;height:auto}
.lb-ill .lb-glow{opacity:0;filter:blur(4px)}
.lb-ill.on .lb-glow{opacity:1}
.lb-ill .lb-lines{opacity:.42;transition:.25s}
.lb-ill.on .lb-lines{opacity:1;filter:drop-shadow(0 0 2px #78dcff77)}
.lb-switch{display:flex;align-items:center;gap:9px;margin:auto;background:#ffffff15;border:1px solid #ffffff70;border-radius:30px;min-height:43px;padding:8px 22px;color:#fff;font:inherit;font-weight:bold;cursor:pointer;touch-action:manipulation}
.lb-switch:hover{background:#ffffff29}
.lb-switch svg{width:1.3em;height:1.3em;stroke:#8ffbe2;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.lb-hint{font-size:14px;text-align:center;color:#545564;margin:8px 0 0}
@media(prefers-reduced-motion:reduce){.lb-ill .lb-lines{transition:none}}
`;

export default function LightBoardDemo() {
  const [on, setOn] = useState(true);
  return (
    <div>
      <style>{CSS}</style>
      <div className={`lb-ill${on ? " on" : ""}`}>
        <svg
          className="lb-drawing"
          viewBox="0 0 520 343"
          role="img"
          aria-label="Ilustracija rakete, planeta i zvijezda na prozirnoj tabli"
        >
          <defs>
            <linearGradient id="lb-glass" x2="1" y2="1">
              <stop stopColor="white" stopOpacity=".14" />
              <stop offset=".5" stopColor="#bff" stopOpacity=".01" />
              <stop offset="1" stopColor="#80d6ff" stopOpacity=".14" />
            </linearGradient>
            <linearGradient id="lb-base" x2="0" y2="1">
              <stop stopColor="#97b1cc" />
              <stop offset=".25" stopColor="#f4f8ff" />
              <stop offset="1" stopColor="#a5b7d8" />
            </linearGradient>
            <path id="lb-star" d="M0 -13 Q1 -1 10 0 Q1 1 0 13 Q-1 1 -10 0 Q-1 -1 0 -13Z" />
            <g id="lb-sky" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" fill="none">
              <g stroke="#4de7ff" transform="rotate(38 252 164)">
                <path d="M252 43C196 99 209 173 226 212H278C295 173 308 99 252 43Z" />
                <path
                  stroke="#ff5ea8"
                  d="M222 91Q252 79 282 91M218 155Q180 180 185 234L224 206M286 155Q324 180 319 234L280 206M224 199H280"
                />
                <circle cy="132" cx="252" r="21" stroke="#ffdc58" />
                <path stroke="#fff" d="M241 131q0-8 9-10" />
                <path d="M230 212v10h44v-10" />
                <path stroke="#ff9b40" d="M236 230Q232 252 252 280Q272 252 268 230M250 231q-2 11 2 21" />
              </g>
              <g transform="translate(130 114) rotate(-20)">
                <circle r="27" stroke="#fb79bd" />
                <path stroke="#ffd256" d="M-25-7C-97 1-6 21 43 6Q57 0 25-7" />
              </g>
              <g stroke="#82ffb6">
                <use href="#lb-star" x="177" y="65" />
                <use href="#lb-star" x="349" y="198" />
                <use href="#lb-star" x="117" y="224" />
              </g>
              <g stroke="#ffdb66">
                <use href="#lb-star" x="399" y="108" />
                <use href="#lb-star" x="273" y="242" />
                <path d="M105 180h12m-6-6v12M368 58h12m-6-6v12M205 110h12m-6-6v12" />
              </g>
              <g stroke="#62ccff">
                <circle cx="149" cy="175" r="4" />
                <circle cx="404" cy="237" r="4" />
                <circle cx="252" cy="64" r="4" />
                <path d="M363 150q20 16 45-3m-42 15q19 10 37-2M321 243l-6 10m16-10-4 6M161 238l23-29M149 225l22-24" />
              </g>
            </g>
          </defs>
          <ellipse cx="260" cy="306" rx="202" ry="16" fill="#090822" opacity=".35" />
          <rect x="58" y="23" width="404" height="267" fill="url(#lb-glass)" stroke="#aadaff" strokeWidth="2.2" rx="16" />
          <path d="M73 30h65L65 164V41Q65 30 73 30M160 30h18L65 232v-28" opacity=".04" fill="white" />
          <use href="#lb-sky" className="lb-glow" />
          <use href="#lb-sky" className="lb-lines" />
          <path
            d="M95 279H425Q435 279 437 287L443 304Q444 311 437 311H83Q76 311 77 304L83 287Q85 279 95 279Z"
            fill="url(#lb-base)"
          />
          <path d="M97 280H423" stroke="#82faff" strokeWidth="4" className="lb-glow" />
          <circle cx="412" cy="296" r="4" fill="#333966" />
          <path d="M231 295h58" stroke="#526087" strokeWidth="4" strokeLinecap="round" />
        </svg>
        <button type="button" className="lb-switch" aria-pressed={on} onClick={() => setOn((v) => !v)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 2v10M7 5a9 9 0 1 0 10 0" />
          </svg>
          <span>{on ? "Ugasi svjetlo" : "Upali svjetlo"}</span>
        </button>
      </div>
      <p className="lb-hint">Isprobaj svjetlo na ilustraciji table.</p>
    </div>
  );
}
