"use client";
// Controles visibles para cambiar el modo de efectos (3D / Sobrio), el color del CRM (barra de color),
// el fondo (oscuro / claro) y el idioma (Español / English).
// Todo se guarda en cookies por un año. Efectos, color y fondo cambian al instante; el idioma recarga
// los textos desde el servidor para que menús, etiquetas y mensajes del sistema queden en el mismo idioma.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { dict, FX_COOKIE, LANG_COOKIE, THEME_COOKIE, type FxMode, type FxTheme, type Lang } from "./i18n";
import { HUE_COOKIE, hueVars, ORIGINAL_HUE } from "./theme-hue";

const YEAR = 60 * 60 * 24 * 365;
const save = (name: string, value: string) => {
  document.cookie = `${name}=${value}; Path=/prospectos/autopilot; Max-Age=${YEAR}; SameSite=Lax; Secure`;
};
const forget = (name: string) => {
  document.cookie = `${name}=; Path=/prospectos/autopilot; Max-Age=0; SameSite=Lax; Secure`;
};
const mainFx = () => document.querySelector<HTMLElement>("main.fx");

/** Pone (o quita) en <main className="fx"> las variables del tono elegido. */
function paint(hue: number | null, light: boolean) {
  const main = mainFx();
  if (!main) return;
  const keys = Object.keys(hueVars(ORIGINAL_HUE, false));
  keys.forEach((k) => main.style.removeProperty(k));
  if (hue === null) return;
  Object.entries(hueVars(hue, light)).forEach(([k, v]) => main.style.setProperty(k, v));
}

export default function ExperienceControls({ lang, mode, theme = "azul", hue = null }: { lang: Lang; mode: FxMode; theme?: FxTheme; hue?: number | null }) {
  const router = useRouter();
  const [current, setCurrent] = useState(mode);
  const [light, setLight] = useState(theme === "claro");
  const [tone, setTone] = useState<number | null>(hue);
  const [pending, start] = useTransition();
  const t = dict(lang);

  const setMode = (next: FxMode) => {
    setCurrent(next);
    save(FX_COOKIE, next);
    mainFx()?.setAttribute("data-fx-mode", next);
  };
  // El tema de base solo decide el fondo: "azul" (oscuro) o "claro". El color sale de la barra.
  const setBase = (nextLight: boolean, nextTone: number | null) => {
    const base: FxTheme = nextLight ? "claro" : "azul";
    save(THEME_COOKIE, base);
    mainFx()?.setAttribute("data-fx-theme", base);
    paint(nextTone, nextLight);
  };
  const setHue = (next: number) => {
    setTone(next);
    save(HUE_COOKIE, String(next));
    setBase(light, next);
  };
  const resetHue = () => {
    setTone(null);
    forget(HUE_COOKIE);
    setBase(light, null);
  };
  const setBackground = (nextLight: boolean) => {
    setLight(nextLight);
    setBase(nextLight, tone);
  };
  const setLang = (next: Lang) => {
    if (next === lang) return;
    save(LANG_COOKIE, next);
    document.documentElement.lang = next;
    start(() => router.refresh());
  };

  const shown = tone ?? ORIGINAL_HUE;
  return <div className="fx-controls">
    <div className="fx-seg" role="group" aria-label={t.effectsHelp}>
      <span className="fx-seg-label">{t.effects}</span>
      <button type="button" aria-pressed={current === "3d"} onClick={() => setMode("3d")}>{t.effects3d}</button>
      <button type="button" aria-pressed={current === "sobrio"} onClick={() => setMode("sobrio")}>{t.effectsCalm}</button>
    </div>
    <div className="fx-seg fx-hue" role="group" aria-label={t.colorHelp}>
      <span className="fx-seg-label">{t.color}</span>
      <span className="fx-hue-swatch" aria-hidden="true" style={{ background: `hsl(${shown} 90% 55%)` }} />
      <input type="range" min={0} max={359} step={1} value={shown} className="fx-hue-range"
        aria-label={t.colorSlider} title={t.colorSlider}
        onChange={(e) => setHue(Number(e.target.value))} />
      <button type="button" aria-pressed={tone === null} title={t.colorOriginalHelp} onClick={resetHue}>{t.colorOriginal}</button>
    </div>
    <div className="fx-seg" role="group" aria-label={t.backgroundHelp}>
      <span className="fx-seg-label">{t.background}</span>
      <button type="button" aria-pressed={!light} onClick={() => setBackground(false)}>{t.bgDark}</button>
      <button type="button" aria-pressed={light} onClick={() => setBackground(true)}>{t.bgLight}</button>
    </div>
    <div className="fx-seg" role="group" aria-label={t.languageHelp} aria-busy={pending}>
      <button type="button" lang="es" aria-pressed={lang === "es"} onClick={() => setLang("es")}>Español</button>
      <button type="button" lang="en" aria-pressed={lang === "en"} onClick={() => setLang("en")}>English</button>
    </div>
  </div>;
}
