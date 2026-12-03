#!/usr/bin/env python3
"""Gold set for sentences.py (ES/EN business scripts). Run: python3 tools/avatar-portrait/test_sentences.py"""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from sentences import split_sentences, naive_split

GOLD = [  # (text, [kinds of each sentence in order])
 ("Hola, soy Axira. ¿En qué te ayudo?", ["statement", "question"]),
 ("El Sr. Pérez llamó ayer. ¿Le devuelvo la llamada?", ["statement", "question"]),
 ("La Dra. Rivera atiende de 8 a 5. Llama al 787-450-3679.", ["statement", "statement"]),
 ("Enviamos a todo EE. UU. y Puerto Rico. ¿Te interesa?", ["statement", "question"]),
 ("Visita axiomaisolutions.org hoy. ¡Es gratis!", ["statement", "exclaim"]),
 ("El precio subió 3.5 por ciento. ¿Lo sabías?", ["statement", "question"]),
 ("Si quieres, ¿te llamo mañana? Así lo vemos juntos.", ["question", "statement"]),
 ("Espera... déjame revisar. Listo.", ["statement", "statement"]),
 ("¿Tienes citas el sábado? ¿Y el domingo?", ["question", "question"]),
 ("¡Gracias por escribirnos! Te contestamos pronto.", ["exclaim", "statement"]),
 ("Mr. Smith called at 3 p.m. Do you want me to call back?", ["statement", "question"]),
 ("We ship to the U.S. and Canada. Need a quote?", ["statement", "question"]),
 ("Our plan costs $49.99 a month. That includes calls, e.g. support and sales.", ["statement", "statement"]),
 ("Is it open on Sundays? Yes. From 9 to 1.", ["question", "statement", "statement"]),
 ("Escríbele a contacto@axiomaisolutions.org. ¿Algo más?", ["statement", "question"]),
 ("Tenemos piezas para Toyota, Honda, etc. ¿Qué modelo tienes?", ["statement", "question"]),
 ("La cita es a las 10 a.m. ¿Te sirve?", ["statement", "question"]),
 ("Pregunta por la Lic. Torres. Ella te ayuda.", ["statement", "statement"]),
 ("¿¡En serio!? Sí, en serio.", ["question", "statement"]),
 ("Ok. Listo. Nos vemos.", ["statement", "statement", "statement"]),
]

def main():
    ok_new = ok_old = 0; kind_ok = 0; total_k = 0
    for text, kinds in GOLD:
        new = split_sentences(text); old = naive_split(text)
        ok_new += len(new) == len(kinds); ok_old += len(old) == len(kinds)
        if len(new) == len(kinds):
            kind_ok += sum(k == g for (_, _, k), g in zip(new, kinds)); total_k += len(kinds)
        if len(new) != len(kinds) or [k for *_, k in new] != kinds:
            print("FALLA:", text, "→", [(text[s:e], k) for s, e, k in new])
    n = len(GOLD)
    print(f"oraciones bien cortadas: nuevo {ok_new}/{n}, ingenuo {ok_old}/{n}; tipo correcto {kind_ok}/{total_k}")
    return ok_new == n and kind_ok == total_k

if __name__ == "__main__":
    sys.exit(0 if main() else 1)
