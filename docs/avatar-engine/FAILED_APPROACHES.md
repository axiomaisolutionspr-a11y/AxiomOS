# Enfoques que fallaron (no repetir sin una variable nueva)

| Fecha | Intento | Resultado | Por qué |
|---|---|---|---|
| 2-dic | Mezclar en píxeles dos bocas decodificadas | boca doble y borrosa | se superponen dos contornos |
| 2-dic | Referencia = el mismo cuadro que ya habla | la boca repetía el habla original | MuseTalk se entrenó con referencias de otra boca |
| 3-dic | Recuperación con biblioteca de 12 s | correlación 0.26, p/b/m 0.68 | pocas formas de boca |
| 3-dic | Costo de salto ×15 en silencio | la boca "hablaba" en la pausa | seguir al cuadro siguiente costaba 0: reproducía la grabación |
| 3-dic | Recuperación para Axira con su video de 5.6 s | error de forma 0.13, correlación −0.02 | material insuficiente y girado 35° |
| 3-dic | LivePortrait, Axira movida por su propio video viejo | borde rectangular en la frente y el pelo | giros grandes del video conductor + recorte 2.3 (el borde cae en la cara) |
| 3-dic | LivePortrait, Axira movida por Rolando al 100 % | muecas de Rolando (labios fruncidos, ojos apretados) | la expresión es personal; se copió entera |
| 3-dic | Igual pero labios 0 y expresión 45 % | ojos cerrados 2–3 s | se copió la apertura lenta de los ojos de Rolando (miraba abajo) |
| 3-dic | Igual, todos los parpadeos del conductor (3 en 4 s) | 30–33 parpadeos/min | el cuerpo de 4 s se repite ida y vuelta | `--keep-blinks 1` → 16.8/min |
| 3-dic | Descargar pesos de Hugging Face con el método nuevo (xet) | error de red | el servidor cas-server.xethub.hf.co no está permitido | `HF_HUB_DISABLE_XET=1` |
| 3-dic | Bocas reales de Axira con biblioteca de 5 s | se descartó sola (error 0.076) | pocas formas de boca, igual que Rolando con 12 s | grabar 1–2 min |
| 3-dic | Video nuevo de Axira directo como cuerpo (v3) | pausas cerradas 15 %, correlación 0.18 | descansa sonriendo con labios separados; el cuerpo ya habla | cuadro con labios cerrados + LivePortrait (v4) |
| 3-dic | Calibrar la apertura por momentos (σ real / σ generado) | perdió en validación cruzada contra ridge | 130 cuadros, mucho ruido por bloque | se usa ridge; repetir con más video |
| 6-dic | Viento por deformación 2D (16 mechones con retardo, `hair_wind.py`) | el cabello se sigue leyendo como masa; ligera y moderada casi iguales (band_corr 0.73 / 0.60) | mover píxeles existentes no crea huecos entre mechones, puntas sueltas ni oclusión | generativo o 3D |
| 6-dic | Viento escrito en el prompt de LongCat-Video-Avatar (v9: calma / ligera / moderada, misma semilla) | las 3 tomas casi idénticas: diferencia media 4–5/255, movimiento propio del cabello 81/82/84, band_corr 0.97–0.98, fondo igual | el modelo de avatar decide el movimiento por audio + foto + semilla; casi ignora el texto de ambiente | probar un modelo general que obedezca el movimiento (LongCat base i2v, Wan) y luego doblar la boca |
| 6-dic | Santa prueba 1 hecha en CPU (boca tipo Wav2Lip) | parche rosado que borra la barba del mentón, boca casi quieta en "jo jo jo"; SyncNet 2.86; barba–quijada −0.12 | la red de boca a 96 px pinta una elipse lisa sobre el vello | retrato limpio con Qwen-Image-Edit + LongCat-Avatar completo (prueba 2: SyncNet 5.69, barba–quijada 0.83) |
| 6-dic | InfiniteTalk en imagen propia con Python 3.10 + torch 2.4.1 | Modal 1.7 ya no acepta Python 3.10; luego diffusers nuevo exige torch ≥ 2.6 y `multitalk_utils.py` importa xfuser al cargar | la guía oficial fija versiones viejas | se monta sobre la imagen de LongCat (3.11, torch 2.6, flash-attn) con xfuser instalado y una prueba de import al construir |
