import "server-only";
import { cookies } from "next/headers";
import { dict, FX_COOKIE, LANG_COOKIE, parseFxMode, parseLang, parseTheme, THEME_COOKIE } from "./i18n";
import { HUE_COOKIE, hueStyle, parseHue } from "./theme-hue";

/** Idioma y modo de efectos elegidos por la persona (cookies; por defecto español y 3D). */
export async function uiPrefs() {
  const jar = await cookies();
  const lang = parseLang(jar.get(LANG_COOKIE)?.value);
  const mode = parseFxMode(jar.get(FX_COOKIE)?.value);
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);
  const hue = parseHue(jar.get(HUE_COOKIE)?.value);
  return { lang, mode, theme, hue, themeStyle: hueStyle(hue, theme), t: dict(lang), locale: lang === "en" ? "en-US" : "es-PR" };
}
