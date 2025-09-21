import { useEffect, useRef, useState } from "react";

export default function Scanner({ rows = 15, cols = 20, speedMs = 90, tail = 8 }) {
  const [activeCol, setActiveCol] = useState(0);
  const [baseHex, setBaseHex] = useState("#00ff00"); // start = pure green

  const dirRef = useRef(1);
  const lastTick = useRef(performance.now());

  // Timeline: Green 12s (hold) → Cyan 10s → Blue 10s → Purple 10s → Pink 10s → loop
  const SEGMENTS = [
    { color: "#00ff00", dur: 12000 }, // Green (hold)
    { color: "#00ffff", dur: 10000 }, // Cyan
    { color: "#0000ff", dur: 10000 }, // Blue
    { color: "#8000ff", dur: 10000 }, // Purple
    { color: "#ff0080", dur: 10000 }, // Pink
  ];
  const TOTAL_MS = SEGMENTS.reduce((s, x) => s + x.dur, 0);

  useEffect(() => {
    let raf;
    const start = performance.now();

    const loop = (now) => {
      // wave movement
      if (now - lastTick.current >= speedMs) {
        lastTick.current = now;
        setActiveCol((c) => {
          const { col, dir } = bounceNext(c, dirRef.current, cols);
          dirRef.current = dir;
          return col;
        });
      }

      // color timeline
      const elapsed = (now - start) % TOTAL_MS;
      const current = colorAtSegmentsHSL(SEGMENTS, elapsed);
      setBaseHex(current); // update per frame (first frame stays pure green)

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [cols, speedMs, TOTAL_MS]);

  const cells = Array.from({ length: rows * cols }, (_, i) => i);
  const gridBg = "#0b0f10";
  const gridLine = "#242a30";

  return (
    <div style={{ background: "#0c1216", minHeight: "100vh" }}>
      <div
        style={{
          width: "min(96vw, 1200px)",
          margin: "0 auto",
          borderRadius: 12,
          background: "#0b0f10",
          padding: 12,
          border: "1px solid #161c20",
          boxShadow: "0 8px 24px rgba(0,0,0,.45)",
        }}
      >
        <div style={{ padding: 6, borderRadius: 10, background: gridBg }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${cols}, 1fr)`,
              gridTemplateRows: `repeat(${rows}, 1fr)`,
              gap: 2,
            }}
          >
            {cells.map((idx) => {
              const c = idx % cols;
              const k = dirRef.current * (c - activeCol); // distance from head (0 at head)

              // defaults
              let bg = gridBg;
              let border = gridLine;
              let shadow = "inset 0 0 0 1px rgba(0,0,0,.25)";

              if (k >= 0 && k <= tail) {
                const tLocal = 1 - k / (tail + 0.0001); // 1 (head) → 0 (tail end)
                const eased = easeInOut(tLocal);

                // ❗ Tail shading: adjust only LIGHTNESS in HSL so hue stays exact
                const shadeHex = shadeByLightness(baseHex, {
                  darken: 0.28 * (1 - eased), // far tail darker
                  lighten: 0.22 * eased,      // near head brighter
                });

                bg = withAlpha(shadeHex, 0.98);
                border = withAlpha(mixRgb(gridLine, shadeHex, 0.45), 1); // subtle pick-up
                shadow = `0 0 ${6 + 10 * eased}px ${withAlpha(shadeHex, 0.55)},
                          0 0 ${14 + 18 * eased}px ${withAlpha(shadeHex, 0.28)},
                          inset 0 0 0 1px rgba(0,0,0,.25)`;
              }

              return (
                <div
                  key={idx}
                  style={{
                    aspectRatio: "1 / 1",
                    borderRadius: 6,
                    background: bg,
                    border: `1px solid ${border}`,
                    boxShadow: shadow,
                    transition: "background 140ms linear, box-shadow 140ms linear, border-color 140ms linear",
                  }}
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- helpers ---------- */
function bounceNext(col, dir, cols) {
  let nextCol = col + dir;
  let nextDir = dir;
  if (nextCol >= cols - 1) { nextCol = cols - 1; nextDir = -1; }
  else if (nextCol <= 0)   { nextCol = 0;       nextDir = 1; }
  return { col: nextCol, dir: nextDir };
}
const easeInOut = (t) => (t < 0.5 ? 4*t*t*t : 1 - Math.pow(-2*t+2,3)/2);

/* --- Color core (HSL for timeline, L-only for shading) --- */

// Interpolate along timeline (hold green, then forward blends)
function colorAtSegmentsHSL(segments, tMs) {
  const total = segments.reduce((s, x) => s + x.dur, 0);
  let t = tMs % total;

  // 1) Hold pure green for full 12s
  if (t < segments[0].dur) return segments[0].color;
  t -= segments[0].dur;

  // 2) Interpolate remaining segments, forward hue only
  for (let i = 1; i < segments.length; i++) {
    const cur = segments[i];
    if (t < cur.dur) {
      const next = segments[(i + 1) % segments.length];
      const local = t / cur.dur;
      const eased = easeInOut(local);
      return mixHslForward(cur.color, next.color, eased);
    }
    t -= cur.dur;
  }
  return segments[0].color;
}

// Forward hue mix (for color-to-color blends only)
function mixHslForward(aHex, bHex, t) {
  const a = hexToHsl(aHex), b = hexToHsl(bHex);
  let dh = b.h - a.h;
  if (dh <= 0) dh += 1; // force clockwise
  const h = (a.h + dh * t) % 1;
  const s = a.s + (b.s - a.s) * t;
  const l = a.l + (b.l - a.l) * t;
  return hslToHex({ h, s, l });
}

// Shade by lightness only (no hue change!)
function shadeByLightness(hex, { darken = 0, lighten = 0 }) {
  const hsl = hexToHsl(hex);
  const l1 = clamp01(hsl.l * (1 - darken)); // darken
  const l2 = clamp01(l1 + lighten);         // then lighten
  return hslToHex({ h: hsl.h, s: hsl.s, l: l2 });
}

/* --- generic color utils --- */
function clamp01(v){ return Math.max(0, Math.min(1, v)); }
function hexToRgb(hex){ const x=hex.replace("#",""); const n=parseInt(x.length===3?x.replace(/(.)/g,"$1$1"):x,16); return {r:(n>>16)&255,g:(n>>8)&255,b:n&255}; }
function rgbToHex({r,g,b}){ const to=v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,"0"); return `#${to(r)}${to(g)}${to(b)}`; }
function rgbToHsl({r,g,b}){ r/=255; g/=255; b/=255; const max=Math.max(r,g,b), min=Math.min(r,g,b); let h,s,l=(max+min)/2;
  if(max===min){ h=s=0; } else { const d=max-min; s=l>.5?d/(2-max-min):d/(max+min);
    switch(max){ case r: h=(g-b)/d+(g<b?6:0); break; case g: h=(b-r)/d+2; break; case b: h=(r-g)/d+4; break; } h/=6; }
  return {h,s,l}; }
function hslToRgb({h,s,l}){ const hue2rgb=(p,q,t)=>{ if(t<0)t+=1; if(t>1)t-=1; if(t<1/6)return p+(q-p)*6*t; if(t<1/2)return q; if(t<2/3)return p+(q-p)*(2/3-t)*6; return p; };
  let r,g,b; if(s===0){ r=g=b=l; } else { const q=l<.5?l*(1+s):l+s-l*s; const p=2*l-q; r=hue2rgb(p,q,h+1/3); g=hue2rgb(p,q,h); b=hue2rgb(p,q,h-1/3); }
  return {r:r*255,g:g*255,b:b*255}; }
function hexToHsl(hex){ return rgbToHsl(hexToRgb(hex)); }
function hslToHex(hsl){ return rgbToHex(hslToRgb(hsl)); }

// simple RGB mixer (no hue rotation) – useful for borders
function mixRgb(aHex, bHex, t){
  const a=hexToRgb(aHex), b=hexToRgb(bHex);
  const lerp=(x,y)=>Math.round(x+(y-x)*t);
  return rgbToHex({ r: lerp(a.r,b.r), g: lerp(a.g,b.g), b: lerp(a.b,b.b) });
}

function withAlpha(hex,a=1){ const {r,g,b}=hexToRgb(hex); return `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a})`; }
