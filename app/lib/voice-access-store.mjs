// Lectura y escritura del acceso a "Hablar con Axira". Si la tabla aún no existe, nadie se queda sin la función:
// el cliente nuevo la ve como "gratis por 30 días" y la prueba empieza cuando la tabla esté creada.
import { VOICE_FEATURE, VENDOR_TENANT, accessState, trialEndsAt } from "./feature-access.mjs";

export const crmTenant = () => (process.env.CRM_TENANT_ID || VENDOR_TENANT).trim().slice(0, 80) || VENDOR_TENANT;

export async function loadVoiceAccess(sql, tenant = crmTenant(), now = new Date()) {
  if (tenant === VENDOR_TENANT) return accessState(null, { tenant, now });
  try {
    const rows = await sql`SELECT status, trial_started_at, trial_ends_at, paid_until FROM axiomos_commercial.feature_access WHERE tenant_id=${tenant} AND feature=${VOICE_FEATURE} LIMIT 1`;
    return accessState(rows[0] ?? null, { tenant, now });
  } catch {
    return accessState(null, { tenant, now });
  }
}

/** Empieza la prueba la primera vez que se usa la voz. No la reinicia si ya existe. */
export async function beginVoiceTrial(sql, tenant = crmTenant(), now = new Date()) {
  if (tenant === VENDOR_TENANT) return accessState(null, { tenant, now });
  await sql`INSERT INTO axiomos_commercial.feature_access (tenant_id, feature, status, trial_started_at, trial_ends_at)
    VALUES (${tenant}, ${VOICE_FEATURE}, 'trial', ${now.toISOString()}, ${trialEndsAt(now).toISOString()})
    ON CONFLICT (tenant_id, feature) DO NOTHING`;
  return loadVoiceAccess(sql, tenant, now);
}
