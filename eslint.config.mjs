import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Copias de respaldo de la portada: no son rutas ni se publican.
    "page_BACKUP*.tsx",
    "app/page_BACKUP*.tsx",
  ]),
  {
    // Script CommonJS de pruebas.
    files: ["**/*.cjs"],
    rules: { "@typescript-eslint/no-require-imports": "off", "@next/next/no-assign-module-variable": "off" },
  },
]);

export default eslintConfig;
