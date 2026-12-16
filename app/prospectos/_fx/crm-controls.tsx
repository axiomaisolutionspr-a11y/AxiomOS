"use client";
// Barra de apariencia del CRM principal: Efectos (3D/Sobrio), Color (barra) y Fondo (Oscuro/Claro).
// Igual que en el Demo Autopilot, pero solo en español y con cookies propias del CRM.
import { useState } from "react";
import { CRM_FX_COOKIE, CRM_HUE_COOKIE, CRM_THEME_COOKIE, type FxMode, type FxTheme } from "./crm-look";
import { hueVars, ORIGINAL_HUE } from "./theme-hue";

const YEAR = 60 * 60 * 24 * 365;
const save = (name: string, value: string) => { document.cookie = `${name}=${value}; Path=/prospectos; Max-Age=${YEAR}; SameSite=Lax; Secure`; };
const forget = (name: string) => { document.cookie = `${name}=; Path=/prospectos; Max-Age=0; SameSite=Lax; Secure`; };
const mainFx = () => document.querySelector<HTMLElement>("main.fx");

function paint(hue: number | null, light: boolean) {
  const main = mainFx();
  if (!main) return;
  Object.keys(hueVars(ORIGINAL_HUE, false)).forEach((k) => main.style.removeProperty(k));
  if (hue === null) return;
  Object.entries(hueVars(hue, light)).forEach(([k, v]) => main.style.setProperty(k, v));
}

export default function CrmControls({ mode, theme, hue }: { mode: FxMode; theme: FxTheme; hue: number | null }) {
  const [current, setCurrent] = useState(mode);
  const [light, setLight] = useState(theme === "claro");
  const [tone, setTone] = useState<number | null>(hue);

  const setMode = (next: FxMode) => { setCurrent(next); save(CRM_FX_COOKIE, next); mainFx()?.setAttribute("data-fx-mode", next); };
  const setBase = (nextLight: boolean, nextTone: number | null) => {
    const base: FxTheme = nextLight ? "claro" : "azul";
    save(CRM_THEME_COOKIE, base);
    mainFx()?.setAttribute("data-fx-theme", base);
    paint(nextTone, nextLight);
  };
  const setHue = (next: number) => { setTone(next); save(CRM_HUE_COOKIE, String(next)); setBase(light, next); };
  const resetHue = () => { setTone(null); forget(CRM_HUE_COOKIE); setBase(light, null); };
  const setBackground = (nextLight: boolean) => { setLight(nextLight); setBase(nextLight, tone); };

  const shown = tone ?? ORIGINAL_HUE;
  const [open, setOpen] = useState(false); // Efectos, Color y Fondo quedan detrás del botón «Modo»
  return <div className="crm-mode">
    <button type="button" className="crm-mode-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
      <span aria-hidden="true" className="fx-hue-swatch" style={{ background: `hsl(${shown} 90% 55%)` }} /> Modo
    </button>
    {open && <div className="fx-controls crm-fx-controls" role="group" aria-label="Personalizar el CRM">
    <div className="fx-seg" role="group" aria-label="Cambiar entre efectos 3D y modo sobrio">
      <span className="fx-seg-label">Efectos</span>
      <button type="button" aria-pressed={current === "3d"} onClick={() => setMode("3d")}>3D</button>
      <button type="button" aria-pressed={current === "sobrio"} onClick={() => setMode("sobrio")}>Sobrio</button>
    </div>
    <div className="fx-seg fx-hue" role="group" aria-label="Escoger el color del CRM">
      <span className="fx-seg-label">Color</span>
      <span className="fx-hue-swatch" aria-hidden="true" style={{ background: `hsl(${shown} 90% 55%)` }} />
      <input type="range" min={0} max={359} step={1} value={shown} className="fx-hue-range"
        aria-label="Desliza para escoger el color del CRM" title="Desliza para escoger el color del CRM"
        onChange={(e) => setHue(Number(e.target.value))} />
      <button type="button" aria-pressed={tone === null} title="Volver al azul original de AxiomAI" onClick={resetHue}>Original</button>
    </div>
    <div className="fx-seg" role="group" aria-label="Cambiar entre fondo oscuro y claro">
      <span className="fx-seg-label">Fondo</span>
      <button type="button" aria-pressed={!light} onClick={() => setBackground(false)}>Oscuro</button>
      <button type="button" aria-pressed={light} onClick={() => setBackground(true)}>Claro</button>
    </div>
    </div>}
  </div>;
}
