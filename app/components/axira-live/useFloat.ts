"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export const BUBBLE = 104;
const KEY = "axira-circulo";
type Pos = { x: number; y: number };

/** Deja el círculo siempre dentro de la pantalla (abajo queda sitio para la etiqueta). */
function clamp(p: Pos): Pos {
  return {
    x: Math.min(Math.max(8, p.x), Math.max(8, window.innerWidth - BUBBLE - 8)),
    y: Math.min(Math.max(16, p.y), Math.max(16, window.innerHeight - BUBBLE - 40)),
  };
}

/** Círculo que se arrastra con el dedo o el mouse. Un toque sin moverlo es un toque normal. Recuerda dónde se dejó. */
export function useFloat(active: boolean, onTap: () => void) {
  const [pos, setPos] = useState<Pos | null>(null);
  const drag = useRef<{ dx: number; dy: number; sx: number; sy: number; moved: boolean } | null>(null);
  const last = useRef<Pos | null>(null);
  const skipClick = useRef(false);
  const move = useCallback((p: Pos) => { last.current = clamp(p); setPos(last.current); }, []);

  const place = useCallback(() => {
    let saved: Pos | null = null;
    try { saved = JSON.parse(localStorage.getItem(KEY) || "null") as Pos | null; } catch { /* sin almacenamiento */ }
    move(saved && Number.isFinite(saved.x) && Number.isFinite(saved.y) ? saved : { x: 14, y: window.innerHeight - BUBBLE - 120 });
  }, [move]);

  useEffect(() => {
    if (!active) return;
    const fit = () => { if (last.current) move(last.current); };
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [active, move]);

  const handlers = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      const p = last.current;
      if (!p || e.button !== 0) return;
      skipClick.current = false;
      drag.current = { dx: e.clientX - p.x, dy: e.clientY - p.y, sx: e.clientX, sy: e.clientY, moved: false };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (!d) return;
      if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 8) return;
      d.moved = true;
      move({ x: e.clientX - d.dx, y: e.clientY - d.dy });
    },
    onPointerUp: () => {
      const d = drag.current; drag.current = null;
      if (!d?.moved) return;
      skipClick.current = true;
      try { localStorage.setItem(KEY, JSON.stringify(last.current)); } catch { /* sin almacenamiento */ }
    },
    onPointerCancel: () => { drag.current = null; },
    onClick: () => { if (skipClick.current) { skipClick.current = false; return; } onTap(); },
  };
  return { pos, place, handlers };
}
