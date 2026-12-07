#!/usr/bin/env python3
"""AxiomAI — split a script into sentences (ES/EN) and tell questions, exclamations and statements apart.

Why (CS50 AI week 6, "Tokenization"): splitting on spaces or on every period breaks on "Sr.", "EE. UU.",
"3.5", "axiomaisolutions.org" and "...", and a wrong split moves the brow raise of a question onto the wrong
words. Rule used here: a boundary is end punctuation (. ! ? …) followed by space and then something that can
start a sentence (capital letter, ¿, ¡, digit, quote), unless the word before the period is a known
abbreviation or a single-letter initial. The kind comes from the end punctuation (Spanish ¿…? included).

    from sentences import split_sentences
    split_sentences("Hola, Sr. Pérez. ¿Le llamo mañana?")  → [(0, 17, "statement"), (18, 35, "question")]
"""
import re

ABBR = {w.lower() for w in """
sr sra srta sres dr dra drs lic ing arq prof profa gral cap sto sta av ave avda blvd cía cia inc ltd llc corp
etc ej pág pag núm num no tel ext dpto depto aprox máx min mín vs ud uds vd vds atte p ej ee uu
mr mrs ms jr st mt dept est approx fig vol jan feb mar apr jun jul aug sep sept oct nov dec a.m p.m e.g i.e
""".split()}
# abbreviations that often END a sentence ("…, etc.", "a las 10 a.m."): a boundary when what follows clearly
# starts a sentence (¿, ¡, or a usual opener), otherwise not
FINAL_OK = {"etc", "a.m", "p.m", "am", "pm", "inc", "llc", "ltd", "corp", "uu", "u.s", "us"}
OPENERS = {w.lower() for w in """
do does did is are was were can could would will should may i we you he she they it the this that there what
when where why how who please thanks thank yes no ok
te le les lo la los las nos me se qué cuándo dónde cómo quién cuál por para el ella ellos nosotros usted
gracias sí no claro también además entonces si
""".split()}
END = re.compile(r"[.!?…]+[\"'”’)\]»]*")
START_OK = re.compile(r"[\"'“‘(\[«¿¡]*[A-ZÁÉÍÓÚÜÑ0-9¿¡]")


def _is_abbrev(text, dot_pos):
    m = re.search(r"([\wÁÉÍÓÚÜÑáéíóúüñ.]+)$", text[:dot_pos])
    if not m: return False
    tok = m.group(1).rstrip(".")
    last = tok.split(".")[-1].lower()
    if len(last) == 1 and last.isalpha(): return True            # initials: "J. Pérez", "EE. UU."
    return last in ABBR or tok.lower() in ABBR


def split_sentences(text):
    out, start, i = [], 0, 0
    while True:
        m = END.search(text, i)
        if not m: break
        j = m.end(); rest = text[j:]
        sp = re.match(r"\s+", rest)
        if sp is None:
            i = j; continue                                          # "3.5", "axiomai.org", "?!" inside a word
        nxt = rest[sp.end():]
        punct = m.group(0)
        boundary = bool(nxt) and START_OK.match(nxt) is not None
        if boundary and punct.startswith(".") and not punct.startswith("...") and _is_abbrev(text, m.start()):
            tok = re.search(r"([\wÁÉÍÓÚÜÑáéíóúüñ.]+)$", text[:m.start()]).group(1).lower()
            first = re.match(r"[\"'“‘(\[«]*([¿¡]?)(\w*)", nxt)
            boundary = tok in FINAL_OK and (first.group(1) != "" or first.group(2).lower() in OPENERS)
        if boundary or not nxt:
            seg = text[start:j].strip()
            if seg: out.append((start + (len(text[start:j]) - len(text[start:j].lstrip())), j, _kind(seg)))
            start = j + sp.end()
        i = j
    seg = text[start:].strip()
    if seg: out.append((start + (len(text[start:]) - len(text[start:].lstrip())), len(text.rstrip()), _kind(seg)))
    return out


def _kind(seg):
    tail = re.sub(r"[\"'”’)\]»\s]+$", "", seg)
    if "?" in tail[-3:]: return "question"
    if "!" in tail[-3:]: return "exclaim"
    return "statement"


def naive_split(text):
    """Baseline that was used before: split after every . ! ? followed by space."""
    return [s for s in re.split(r"(?<=[.!?])\s+", text.strip()) if s]
