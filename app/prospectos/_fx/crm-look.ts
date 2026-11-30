// Preferencias visuales del CRM principal (mismo look del Demo Autopilot). Solo apariencia:
// efectos 3D/Sobrio, color del CRM y fondo oscuro/claro. Se guardan en cookies del navegador.
import type { CSSProperties } from "react";
import { hueStyle, parseHue } from "./theme-hue";

export type FxMode = "3d" | "sobrio";
export type FxTheme = "azul" | "claro";

export const CRM_FX_COOKIE = "axiomos_crm_fx";
export const CRM_THEME_COOKIE = "axiomos_crm_theme";
export const CRM_HUE_COOKIE = "axiomos_crm_hue";

export const parseFxMode = (v: string | undefined): FxMode => (v === "sobrio" ? "sobrio" : "3d");
export const parseTheme = (v: string | undefined): FxTheme => (v === "claro" ? "claro" : "azul");

export type CrmLook = { mode: FxMode; theme: FxTheme; hue: number | null; style: CSSProperties | undefined };

export function crmLook(read: (name: string) => string | undefined): CrmLook {
  const mode = parseFxMode(read(CRM_FX_COOKIE));
  const theme = parseTheme(read(CRM_THEME_COOKIE));
  const hue = parseHue(read(CRM_HUE_COOKIE));
  return { mode, theme, hue, style: hueStyle(hue, theme) as CSSProperties | undefined };
}
