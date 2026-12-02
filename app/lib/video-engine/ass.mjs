// AxiomAI Video Engine — all on-screen text as one ASS subtitle script (rendered by libass in ffmpeg):
// animated titles, lower thirds, bullets, calls to action and word-by-word (karaoke) captions.
// ASS gives positioning, fades, moves, scaling and per-word highlight with no extra dependencies.

const pad = (n, w = 2) => String(Math.floor(n)).padStart(w, "0");
export const assTime = (sec) => {
  const t = Math.max(0, sec), cs = Math.round((t % 1) * 100) % 100;
  return `${Math.floor(t / 3600)}:${pad((t / 60) % 60)}:${pad(t % 60)}.${pad(cs)}`;
};
/** "#RRGGBB" → ASS "&HAABBGGRR" (alpha 00 = opaque). */
export const assColor = (hex, alpha = 0) => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || "#FFFFFF") || [0, "FF", "FF", "FF"];
  return `&H${pad(alpha.toString(16).toUpperCase(), 2)}${m[3]}${m[2]}${m[1]}`.toUpperCase();
};
const esc = (s) => String(s).replace(/\\/g, "\\\\").replace(/\{/g, "(").replace(/\}/g, ")").replace(/\n/g, "\\N");

/** Wraps text to lines of ≤ maxChars (ASS does not wrap with \an positioning reliably). */
export function wrap(text, maxChars) {
  const words = String(text).split(/\s+/).filter(Boolean), lines = [];
  let cur = "";
  for (const w of words) { if ((cur + " " + w).trim().length > maxChars && cur) { lines.push(cur); cur = w; } else cur = (cur + " " + w).trim(); }
  if (cur) lines.push(cur);
  return lines;
}

function styles(spec) {
  const { w, h, brand } = spec;
  const u = Math.min(w, h) / 1080, big = h > w ? 1.25 : 1; // vertical videos are watched on phones: bigger text
  const font = brand.font || "Poppins";
  // border 1 = outline + shadow; border 3 = opaque box (pills) in the outline/back color
  const st = (name, size, color, bold, outlineColor, outline, shadow, align, border = 1, back = "&H64000000") =>
    `Style: ${name},${font},${Math.round(size * u * big)},${color},${color},${outlineColor},${border === 3 ? outlineColor : back},${bold ? -1 : 0},0,0,0,100,100,0,0,${border},${(outline * u).toFixed(1)},${(shadow * u).toFixed(1)},${align},40,40,40,1`;
  return [
    st("Title", 104, assColor(brand.text), true, assColor("#000000", 0x40), 3, 4, 5),
    st("Subtitle", 56, assColor(brand.text), false, assColor("#000000", 0x50), 2, 2, 5),
    st("Lower", 48, assColor(brand.text), true, assColor(brand.primary), 0, 0, 7),
    st("Bullet", 58, assColor(brand.text), true, assColor("#000000", 0x60), 2, 2, 4),
    st("Callout", 70, assColor("#0B1020"), true, assColor(brand.accent), 22, 0, 5, 3),
    st("CTA", 76, assColor("#FFFFFF"), true, assColor(brand.primary), 26, 0, 5, 3),
    st("Caption", 62, assColor("#FFFFFF"), true, assColor("#000000"), 5, 0, 2),
    st("Box", 10, assColor(brand.primary), false, assColor(brand.primary), 0, 0, 7),
    st("Panel", 10, assColor("#05070F", 0x50), false, assColor("#05070F", 0x50), 0, 0, 7),
  ].join("\n");
}

/** Rounded translucent panel (ASS vector drawing) behind text, for legibility on busy backgrounds. */
function panel(x, y, pw, ph, r, t0, t1) {
  const R = Math.round(r), W = Math.round(pw), H = Math.round(ph);
  const d = `m ${R} 0 l ${W - R} 0 b ${W} 0 ${W} 0 ${W} ${R} l ${W} ${H - R} b ${W} ${H} ${W} ${H} ${W - R} ${H} l ${R} ${H} b 0 ${H} 0 ${H} 0 ${H - R} l 0 ${R} b 0 0 0 0 ${R} 0`;
  return `Dialogue: 0,${assTime(t0)},${assTime(t1)},Panel,,0,0,0,,{\\an7\\pos(${Math.round(x)},${Math.round(y)})\\fad(250,200)\\p1\\bord0\\shad0}${d}{\\p0}`;
}

/** Builds one text layer as ASS events. t0/t1 = absolute times (s) of the layer on the final timeline. */
function textEvents(spec, layer, t0, t1) {
  const { w, h } = spec, u = Math.min(w, h) / 1080, vertical = h > w;
  const fadeIn = layer.anim === "none" ? 0 : 280, fadeOut = 220;
  const ev = [];
  const line = (style, x, y, text, extra = "") => ev.push(`Dialogue: 1,${assTime(t0)},${assTime(t1)},${style},,0,0,0,,{\\pos(${Math.round(x)},${Math.round(y)})\\fad(${fadeIn},${fadeOut})${extra}}${text}`);
  const anim = (x, y) => {
    if (layer.anim === "slide-up") return `\\move(${Math.round(x)},${Math.round(y + 60 * u)},${Math.round(x)},${Math.round(y)},0,350)`;
    if (layer.anim === "slide-left") return `\\move(${Math.round(x + 120 * u)},${Math.round(y)},${Math.round(x)},${Math.round(y)},0,380)`;
    if (layer.anim === "pop") return `\\fscx60\\fscy60\\t(0,260,\\fscx108\\fscy108)\\t(260,380,\\fscx100\\fscy100)`;
    return "";
  };
  const pos = layer.position;
  const cy = pos === "top" ? h * 0.22 : pos === "bottom" ? h * 0.72 : h * (vertical ? 0.36 : 0.42);
  switch (layer.style) {
    case "title": {
      const lines = wrap(layer.text, vertical ? 16 : 26);
      lines.forEach((l, i) => line("Title", w / 2, cy + (i - (lines.length - 1) / 2) * 104 * u, esc(l), layer.anim === "slide-up" || layer.anim === "slide-left" ? `\\an5${anim(w / 2, cy + (i - (lines.length - 1) / 2) * 104 * u)}` : `\\an5${anim()}`));
      break;
    }
    case "subtitle": {
      const lines = wrap(layer.text, vertical ? 26 : 44);
      const y = pos ? cy : h * (vertical ? 0.47 : 0.56);
      lines.forEach((l, i) => line("Subtitle", w / 2, y + i * 64 * u, esc(l), `\\an5${anim(w / 2, y + i * 64 * u)}`));
      break;
    }
    case "lower-third": {
      const x = 70 * u, y = h - (vertical ? 520 : 190) * u;
      const text = esc(layer.text), sub = layer.sub ? `\\N{\\fs${Math.round(32 * u)}\\b0}${esc(layer.sub)}` : "";
      ev.push(`Dialogue: 0,${assTime(t0)},${assTime(t1)},Box,,0,0,0,,{\\an7\\pos(${Math.round(x - 24 * u)},${Math.round(y - 20 * u)})\\fad(${fadeIn},${fadeOut})\\p1\\bord0\\1c${assColor(spec.brand.primary)}\\clip(0,0,0,${h})\\t(0,400,\\clip(0,0,${w},${h}))}m 0 0 l ${Math.round(Math.min(w * 0.8, (layer.text.length * 30 + 80) * u))} 0 l ${Math.round(Math.min(w * 0.8, (layer.text.length * 30 + 80) * u))} ${Math.round((layer.sub ? 120 : 82) * u)} l 0 ${Math.round((layer.sub ? 120 : 82) * u)}{\\p0}`);
      line("Lower", x, y, text + sub, `\\an7${anim(x, y)}`);
      break;
    }
    case "bullets": {
      const items = Array.isArray(layer.items) ? layer.items : String(layer.text).split(/\n|•|;/).map(s => s.trim()).filter(Boolean);
      const x = (vertical ? 110 : 160) * u, y0 = h * (vertical ? 0.32 : 0.3), step = (vertical ? 150 : 100) * u, stagger = 0.45;
      const pw = vertical ? w - 2 * (x - 50 * u) : w * 0.5;
      ev.push(panel(x - 50 * u, y0 - step * 0.75, pw, step * (items.length - 1) + step * 1.5, 28 * u, t0, t1));
      items.forEach((it, i) => {
        const s = t0 + i * stagger;
        ev.push(`Dialogue: 1,${assTime(s)},${assTime(t1)},Bullet,,0,0,0,,{\\an4\\fad(${fadeIn},${fadeOut})\\move(${Math.round(x + 80 * u)},${Math.round(y0 + i * step)},${Math.round(x)},${Math.round(y0 + i * step)},0,320)}{\\1c${assColor(spec.brand.accent)}}●{\\1c${assColor(spec.brand.text)}}  ${wrap(it, vertical ? 24 : 40).map(esc).join("\\N   ")}`);
      });
      break;
    }
    case "callout":
      line("Callout", w / 2, pos ? cy : h * 0.5, esc(layer.text), `\\an5${anim(w / 2, h * 0.5)}`);
      break;
    case "cta":
      line("CTA", w / 2, pos ? cy : h * (vertical ? 0.62 : 0.68), esc(layer.text), `\\an5\\fscx60\\fscy60\\t(0,260,\\fscx108\\fscy108)\\t(260,380,\\fscx100\\fscy100)`);
      break;
  }
  return ev;
}

/**
 * Word-by-word captions. words = [{ text, t (s, absolute) }]; lines of ≤ 3–5 words, the word being
 * spoken highlighted in the brand accent color (karaoke style), or plain blocks.
 */
function captionEvents(spec, words, endOf) {
  const { w, h, captions, brand } = spec, u = Math.min(w, h) / 1080, vertical = h > w;
  const ev = [], per = vertical ? 3 : 5;
  const y = captions.position === "center" ? h * 0.62 : h - (vertical ? 330 : 110) * u;
  for (let i = 0; i < words.length; i += per) {
    const group = words.slice(i, i + per);
    const gEnd = Math.min(endOf(group[group.length - 1]), (words[i + per]?.t ?? Infinity));
    if (captions.style === "block") {
      ev.push(`Dialogue: 2,${assTime(group[0].t)},${assTime(gEnd)},Caption,,0,0,0,,{\\an2\\pos(${Math.round(w / 2)},${Math.round(y)})}${esc(group.map(g => g.text).join(" "))}`);
      continue;
    }
    group.forEach((g, k) => {
      const s = g.t, e = k < group.length - 1 ? group[k + 1].t : gEnd;
      if (e <= s) return;
      const txt = group.map((x, m) => (m === k ? `{\\1c${assColor(brand.accent)}\\fscx106\\fscy106}${esc(x.text)}{\\1c&HFFFFFF&\\fscx100\\fscy100}` : esc(x.text))).join(" ");
      ev.push(`Dialogue: 2,${assTime(s)},${assTime(e)},Caption,,0,0,0,,{\\an2\\pos(${Math.round(w / 2)},${Math.round(y)})}${txt}`);
    });
  }
  return ev;
}

/** Circle as an ASS vector drawing of radius r (4 bezier arcs). */
const circle = (r) => { const k = Math.round(r * 0.5523), R = Math.round(r); return `m 0 ${-R} b ${k} ${-R} ${R} ${-k} ${R} 0 b ${R} ${k} ${k} ${R} 0 ${R} b ${-k} ${R} ${-R} ${k} ${-R} 0 b ${-R} ${-k} ${-k} ${-R} 0 ${-R}`; };

/**
 * Brand motion graphics for scenes without photos: large soft circles in the brand colors drifting
 * slowly, plus a thin accent line. Deterministic per scene (seeded), under all text (layer 0).
 */
function decorEvents(spec, sc, idx) {
  const { w, h, brand } = spec, m = Math.max(w, h), ev = [];
  let seed = (idx + 1) * 9301 + 49297;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const colors = [brand.primary, brand.accent, brand.primary];
  const dur = Math.max(0.5, sc.end - sc.start);
  for (let k = 0; k < 3; k++) {
    const r = m * (0.16 + rnd() * 0.14), x0 = rnd() * w, y0 = rnd() * h, dx = (rnd() - 0.5) * w * 0.18, dy = (rnd() - 0.5) * h * 0.12;
    const alpha = k === 1 ? 0xD8 : 0xB8; // mostly transparent
    ev.push(`Dialogue: 0,${assTime(sc.start)},${assTime(sc.end)},Panel,,0,0,0,,{\\an7\\move(${Math.round(x0)},${Math.round(y0)},${Math.round(x0 + dx)},${Math.round(y0 + dy)},0,${Math.round(dur * 1000)})\\fad(400,300)\\p1\\bord0\\shad0\\blur${Math.round(m / 40)}\\1c${assColor(colors[k])}\\1a&H${alpha.toString(16).toUpperCase()}&}${circle(r)}{\\p0}`);
  }
  // accent line that grows under the top area
  const ly = Math.round(h * (h > w ? 0.12 : 0.14)), lw = Math.round(w * 0.18);
  ev.push(`Dialogue: 0,${assTime(sc.start + 0.2)},${assTime(sc.end)},Panel,,0,0,0,,{\\an7\\pos(${Math.round(w / 2 - lw / 2)},${ly})\\fad(200,250)\\p1\\bord0\\shad0\\1c${assColor(brand.accent)}\\1a&H30&\\clip(0,0,${Math.round(w / 2 - lw / 2)},${h})\\t(0,500,\\clip(0,0,${w},${h}))}m 0 0 l ${lw} 0 l ${lw} ${Math.max(4, Math.round(m / 300))} l 0 ${Math.max(4, Math.round(m / 300))}{\\p0}`);
  return ev;
}

/**
 * Whole-video ASS. scenes carry .start/.end (absolute) and .words (absolute times) after timing.
 */
export function buildASS(spec, scenes) {
  const ev = [];
  scenes.forEach((sc, i) => { if (sc.background && (sc.background.type === "color" || sc.background.type === "gradient") && sc.decor !== false) ev.push(...decorEvents(spec, sc, i)); });
  for (const sc of scenes) {
    for (const l of sc.layers) {
      if (l.type !== "text") continue;
      const t0 = sc.start + (l.start ?? 0.15), t1 = l.end != null ? sc.start + l.end : sc.end - 0.1;
      if (t1 > t0) ev.push(...textEvents(spec, l, t0, t1));
    }
    if (spec.captions.enabled && sc.words?.length) {
      ev.push(...captionEvents(spec, sc.words, (wd) => Math.min(sc.end - 0.05, wd.t + 0.6)));
    }
  }
  return `[Script Info]
ScriptType: v4.00+
PlayResX: ${spec.w}
PlayResY: ${spec.h}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
${styles(spec)}

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${ev.join("\n")}
`;
}
