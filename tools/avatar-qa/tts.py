# Real TTS ground truth: espeak-ng (GPL tool, used only for QA, not shipped) -> wav + word times.
import ctypes, ctypes.util, wave, json, sys, struct
lib=ctypes.cdll.LoadLibrary(ctypes.util.find_library('espeak-ng') or 'libespeak-ng.so.1')
class EV(ctypes.Structure):
    _fields_=[('type',ctypes.c_int),('uid',ctypes.c_uint),('text_position',ctypes.c_int),('length',ctypes.c_int),('audio_position',ctypes.c_int),('sample',ctypes.c_int),('user_data',ctypes.c_void_p),('id',ctypes.c_char*8)]
SR=lib.espeak_Initialize(1,500,None,0)
pcm=bytearray(); events=[]
CB=ctypes.CFUNCTYPE(ctypes.c_int, ctypes.POINTER(ctypes.c_short), ctypes.c_int, ctypes.POINTER(EV))
def cb(wav,n,ev):
    if wav and n>0: pcm.extend(ctypes.string_at(wav,n*2))
    i=0
    while ev[i].type!=0:
        e=ev[i]
        if e.type in (1,7): events.append((e.type,e.text_position,e.length,e.audio_position, e.id[:8]))
        i+=1
    return 0
cbf=CB(cb); lib.espeak_SetSynthCallback(cbf)
def synth(text, voice, rate, path):
    pcm.clear(); events.clear()
    lib.espeak_SetVoiceByName(voice.encode()); lib.espeak_SetParameter(1, rate, 0)
    b=text.encode('utf-8')
    lib.espeak_Synth(b, len(b)+1, 0, 1, 0, 1|0x1000*0, None, None); lib.espeak_Synchronize()
    with wave.open(path,'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(bytes(pcm))
    # map text_position (1-based char) to word char index
    words=[{'i':e[1]-1,'t':e[3],'w':text[e[1]-1:e[1]-1+e[2]]} for e in events if e[0]==1 and e[1]>0 and e[2]>0]
    return {'sr':SR,'dur':len(pcm)/2/SR*1000,'words':words}
if __name__=='__main__':
    print(json.dumps(synth(sys.argv[1], sys.argv[2], int(sys.argv[3]), '/tmp/axq/tts/x.wav'),ensure_ascii=False))
