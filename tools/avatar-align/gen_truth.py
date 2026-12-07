# QA only (espeak-ng is GPL and is NOT shipped): speech audio + exact word/phoneme start times.
# Usage: python3 gen_truth.py corpus.json outdir
# Each item: {id, text, lang:"es"|"en", rate, pauses:[{after_word:n, ms}], noise_db}
# "pauses" inserts silences the text does not show (real speakers do that); the truth is shifted.
import ctypes, ctypes.util, wave, json, sys, os, random, struct
import numpy as np
lib = ctypes.cdll.LoadLibrary(ctypes.util.find_library('espeak-ng') or 'libespeak-ng.so.1')
class EV(ctypes.Structure):
    _fields_ = [('type', ctypes.c_int), ('uid', ctypes.c_uint), ('text_position', ctypes.c_int), ('length', ctypes.c_int),
                ('audio_position', ctypes.c_int), ('sample', ctypes.c_int), ('user_data', ctypes.c_void_p), ('id', ctypes.c_char * 8)]
SR = lib.espeak_Initialize(2, 500, None, 0x0001)  # 2 = synchronous callback mode, phoneme events on
pcm = bytearray(); events = []
CB = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.POINTER(ctypes.c_short), ctypes.c_int, ctypes.POINTER(EV))
def cb(w, n, ev):
    if w and n > 0: pcm.extend(ctypes.string_at(w, n * 2))
    i = 0
    while ev[i].type != 0:
        e = ev[i]
        if e.type in (1, 7): events.append((e.type, e.text_position, e.length, e.audio_position, bytes(e.id).split(b'\0')[0].decode('latin1')))
        i += 1
    return 0
cbf = CB(cb); lib.espeak_SetSynthCallback(cbf)

def synth(text, lang, rate):
    pcm.clear(); events.clear()
    voice = {'es': 'es-419', 'en': 'en-us'}[lang]
    lib.espeak_SetVoiceByName(voice.encode()); lib.espeak_SetParameter(1, rate, 0)
    b = text.encode('utf-8')
    lib.espeak_Synth(b, len(b) + 1, 0, 1, 0, 0, None, None); lib.espeak_Synchronize()
    a = np.frombuffer(bytes(pcm), dtype=np.int16).astype(np.float32) / 32768
    # text_position is 1-based, in characters
    def ci(p):
        return max(0, p - 1)  # espeak counts characters (1-based)
    words = [{'i': ci(e[1]), 't': e[3]} for e in events if e[0] == 1 and e[1] > 0]
    phones = [{'t': e[3], 'p': e[4]} for e in events if e[0] == 7 and e[4] and e[4] not in ('_', '_:', '_!', '||', '_^_')]
    return a, words, phones

def main(corpus, outdir):
    os.makedirs(outdir, exist_ok=True)
    items = json.load(open(corpus))
    rng = np.random.default_rng(7)
    index = []
    for it in items:
        a, words, phones = synth(it['text'], it['lang'], it.get('rate', 160))
        # insert unseen pauses after given words
        shift_points = []
        for p in sorted(it.get('pauses', []), key=lambda p: p['after_word']):
            k = p['after_word']
            if k + 1 < len(words):
                cut = words[k + 1]['t'] - 30
                shift_points.append((cut, p['ms']))
        if shift_points:
            parts, last, total = [], 0, 0
            for cut, ms in shift_points:
                s = int(cut * SR / 1000); parts.append(a[last:s]); parts.append(np.zeros(int(ms * SR / 1000), np.float32)); last = s
            parts.append(a[last:]); a = np.concatenate(parts)
            def sh(t):
                return t + sum(ms for cut, ms in shift_points if t >= cut)
            for w in words: w['t'] = sh(w['t'])
            for p in phones: p['t'] = sh(p['t'])
        # lead-in silence (players never start exactly at the voice)
        lead = it.get('lead_ms', 250)
        a = np.concatenate([np.zeros(int(lead * SR / 1000), np.float32), a, np.zeros(int(0.3 * SR), np.float32)])
        for w in words: w['t'] += lead
        for p in phones: p['t'] += lead
        if it.get('noise_db') is not None:
            rms = np.sqrt(np.mean(a[a != 0] ** 2)) if np.any(a) else 0.05
            a = a + rng.normal(0, rms * 10 ** (it['noise_db'] / 20), a.shape).astype(np.float32)
        a = np.clip(a, -1, 1)
        path = os.path.join(outdir, it['id'] + '.wav')
        with wave.open(path, 'wb') as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((a * 32767).astype(np.int16).tobytes())
        meta = {**it, 'sr': SR, 'dur': len(a) / SR * 1000, 'words': words, 'phones': phones, 'wav': it['id'] + '.wav'}
        json.dump(meta, open(os.path.join(outdir, it['id'] + '.json'), 'w'), ensure_ascii=False)
        index.append(it['id'])
    json.dump(index, open(os.path.join(outdir, 'index.json'), 'w'))
    print(len(index), 'items ->', outdir)

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
