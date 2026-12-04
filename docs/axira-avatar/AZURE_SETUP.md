# Activar la voz precisa (Azure Speech, plan gratis F0)

Sin estos pasos, el avatar sigue con la voz gratis del navegador. Nada se rompe.

## Costo
- Plan **Free (F0)**: 0.5 millones de caracteres de voz neural al mes sin costo (unas 9 horas de habla).
- Al llegar al límite, Azure **rechaza** las peticiones hasta el mes siguiente; no cobra. El avatar pasa solo a la voz del navegador.
- Solo se cobra si el recurso se crea o se cambia a **Standard (S0)**. No lo cambies.
- Microsoft pide una tarjeta al abrir la cuenta para verificar identidad.

## Pasos (los hace el dueño, no Claude)
1. Crear o abrir una cuenta en portal.azure.com.
2. Crear un recurso **Speech** con plan de precios **Free F0**, por ejemplo en la región `eastus`.
3. En el recurso, ir a “Keys and Endpoint” y copiar **KEY 1** y la región.
4. En Vercel → proyecto `axiomai-solutions` → Settings → Environment Variables, agregar primero solo para **Preview**:
   - `AZURE_SPEECH_KEY` (marcar como Sensitive)
   - `AZURE_SPEECH_REGION` (ejemplo: `eastus`)
5. Volver a desplegar el Preview, abrir `/prospectos/avatar` y tocar **Probar frase**. La línea “Voz:” debe decir `azure · es-PR-KarinaNeural`.
6. Si se ve bien, agregar las mismas variables a **Production** y publicar.

## Revertir
Borrar las dos variables en Vercel y volver a desplegar. El avatar vuelve a la voz del navegador.
