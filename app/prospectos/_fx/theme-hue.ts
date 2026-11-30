// Barra de color del CRM: a partir de un solo tono (0–359) genera las variables de color
// (tripletas RGB) que usan futuro.css y futuro-3d.css. Sirve en el servidor y en el navegador.
// Sin tono guardado se ven los colores originales del tema (azul AxiomAI).

export const HUE_COOKIE = "axiomos_hue";
/** Tono del azul original de AxiomAI (el acento neón del tema "azul"). */
export const ORIGINAL_HUE = 199;

export const parseHue = (v: string | undefined): number | null => {
  if (v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 359 ? n : null;
};

function hsl(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = s / 100;
  const lig = l / 100;
  const k = (n: number) => (n + hue / 30) % 12;
  const a = sat * Math.min(lig, 1 - lig);
  const f = (n: number) => Math.round(255 * (lig - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  return `${f(0)} ${f(8)} ${f(4)}`;
}

/**
 * Variables CSS para el tono elegido. Las proporciones copian las del tema azul original
 * (con ORIGINAL_HUE el resultado es prácticamente el mismo azul).
 * Con fondo claro solo cambian los acentos, más oscuros para que se lean sobre blanco.
 */
export function hueVars(h: number, light: boolean): Record<string, string> {
  if (light) {
    return {
      "--fx-a": hsl(h, 98, 39),
      "--fx-a2": hsl(h, 89, 48),
      "--fx-a-soft": hsl(h, 93, 60),
      "--fx-b": hsl(h + 22, 83, 53),
      "--fx-b2": hsl(h + 18, 91, 60),
      "--fx-c": hsl(h + 44, 75, 59),
      "--fx-c2": hsl(h + 36, 89, 74),
      "--fx-tint": hsl(h + 1, 96, 32),
      "--fx-l": hsl(h + 22, 83, 53),
    };
  }
  return {
    "--fx-a": hsl(h, 93, 60),
    "--fx-a2": hsl(h, 89, 48),
    "--fx-a-soft": hsl(h, 95, 74),
    "--fx-b": hsl(h + 22, 83, 53),
    "--fx-b2": hsl(h + 18, 91, 60),
    "--fx-c": hsl(h + 44, 75, 59),
    "--fx-c2": hsl(h + 31, 94, 82),
    "--fx-tint": hsl(h + 4, 100, 82),
    "--fx-l": hsl(h + 20, 100, 75),
    "--fx-s0": hsl(h + 25, 71, 4),
    "--fx-s": hsl(h + 23, 84, 5),
    "--fx-s2": hsl(h + 21, 57, 12),
    "--fx-s3": hsl(h + 21, 51, 24),
    "--fx-t": hsl(h + 21, 100, 95),
    "--fx-t2": hsl(h + 20, 38, 75),
    "--fx-t3": hsl(h, 86, 94),
  };
}

/** Estilo para <main className="fx">: vacío si no hay tono elegido. */
export function hueStyle(hue: number | null, theme: string): Record<string, string> | undefined {
  return hue === null ? undefined : hueVars(hue, theme === "claro");
}
