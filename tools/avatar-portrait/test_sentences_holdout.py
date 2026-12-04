#!/usr/bin/env python3
"""Holdout (written AFTER tuning sentences.py; not used to adjust it). Run once and report as-is."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from sentences import split_sentences, naive_split
HOLD = [
 ("Buenas tardes. Habla Axira, de Mi Autopart. ¿Busca alguna pieza?", 3),
 ("El Ing. Colón revisó el robot. Funciona bien.", 2),
 ("Abrimos a las 8 a.m. y cerramos a las 6 p.m. ¡Te esperamos!", 2),
 ("Cuesta $1,250.00 con instalación. ¿Lo reservo?", 2),
 ("Our office is in San Juan, P.R. Call us anytime.", 2),
 ("Dr. Lee will see you now. Please come in.", 2),
 ("¿Tienes el número de pieza? Si no, ¿me dices el año del carro?", 2),
 ("Mira esto... ¡quedó perfecto! ¿Te gusta?", 2),
 ("Pedidos al 787-454-8757, ext. 2. Gracias.", 2),
 ("It costs 4.5k. Want the details?", 2),
 ("Recogido por U.P.S. hoy. Llega el lunes.", 2),
 ("¡Hola! ¿Qué tal? Bien, gracias.", 3),
]
new = sum(len(split_sentences(t)) == k for t, k in HOLD); old = sum(len(naive_split(t)) == k for t, k in HOLD)
for t, k in HOLD:
    if len(split_sentences(t)) != k: print("FALLA:", t, [t[s:e] for s, e, _ in split_sentences(t)])
print(f"holdout: nuevo {new}/{len(HOLD)}, ingenuo {old}/{len(HOLD)}")
