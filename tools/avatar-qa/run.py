import json, hashlib, time, sys, os, base64
from playwright.sync_api import sync_playwright
OUT='/tmp/axq/out'; os.makedirs(OUT, exist_ok=True)
FAKE=open('/tmp/axq/fake.js').read()
TOKEN=hashlib.sha256(b'axiomos-crm:localtest').hexdigest()
ES=["Buenos días, mi nombre es Axira.","Bienvenido a AxiomAI Solutions.","¿En qué puedo ayudarte hoy?","Podemos automatizar las operaciones de tu negocio.","Muchísimas gracias por comunicarte con nosotros.","Permíteme verificar esa información.","Mi mamá me preparó una buena comida.","Pepe pidió papas para preparar un plato.","Uno, dos, tres, cuatro, cinco."]
EN=["Hello, my name is Axira.","Welcome to AxiomAI Solutions.","How may I help you today?","Thank you for contacting our company.","Please give me a moment to verify your information."]
R={}
TTS=json.load(open('/tmp/axq/tts/index.json'))
def page_for(b, vw, vh, dpr, params=None, tag='normal'):
    ctx=b.new_context(viewport={'width':vw,'height':vh}, device_scale_factor=dpr)
    ctx.add_cookies([{'name':'axiomos_crm_session','value':TOKEN,'url':'http://localhost:3123'}])
    m={r['text']:{'words':r['words'],'dur':r['dur']} for r in TTS if r['tag']==tag}
    init='window.__tts='+json.dumps(m,ensure_ascii=False)+';\n'+FAKE
    if params is not None:
        init += f"\ntry{{localStorage.setItem('avatar-engine:axira:params', {json.dumps(json.dumps(params))})}}catch(e){{}}"
    else:
        init += "\ntry{localStorage.removeItem('avatar-engine:axira:params');Object.keys(localStorage).filter(k=>k.startsWith('avatar-engine:speed')).forEach(k=>localStorage.removeItem(k))}catch(e){}"
    ctx.add_init_script(init)
    p=ctx.new_page(); errs=[]
    p.on('pageerror', lambda e: errs.append(str(e)))
    p.goto('http://localhost:3123/prospectos/avatar'); p.wait_for_selector('canvas[data-avatar-mode=live]', timeout=30000)
    p.wait_for_timeout(800)
    return ctx,p,errs

def say(p, text, lang, boundaries=True, measure_nose=False):
    p.evaluate(f"window.__voiceCfg.boundaries={str(boundaries).lower()}; window.__truth=[]")
    p.click('text=Español' if lang=='es' else 'text=English')
    p.fill('textarea', text)
    p.evaluate("""(nose)=>{ const c=document.querySelector('canvas.face'); const g=c.getContext('2d');
      const k=c.width/480; window.__box=[Math.round(130*k),Math.round(40*k),Math.round(220*k),Math.round(150*k)]; const B=window.__box; window.__ref = nose ? g.getImageData(B[0],B[1],B[2],B[3]).data : null; window.__noseMax=0; window.__restAfter=null; window.__frames=0;
      const t0=performance.now(); let last=t0; window.__gaps=[];
      const loop=()=>{ const n=performance.now(); window.__gaps.push(n-last); last=n; window.__frames++;
        if (window.__ref && window.__frames%3===0){ const B=window.__box; const d=g.getImageData(B[0],B[1],B[2],B[3]).data; let m=0; for(let i=0;i<d.length;i+=16){const v=Math.abs(d[i]-window.__ref[i]); if(v>m)m=v;} if(m>window.__noseMax)window.__noseMax=m; }
        if (performance.now()-t0<20000 && !window.__stopLoop) requestAnimationFrame(loop); };
      window.__stopLoop=false; requestAnimationFrame(loop); }""", measure_nose)
    t0=time.time()
    p.click('text=▶ Probar frase')
    p.wait_for_function("window.speechSynthesis.speaking===false && window.__truth.length>0", timeout=20000)
    p.wait_for_timeout(350)
    st=p.evaluate("""()=>{ window.__stopLoop=true; const s=window.__axiraAvatar.current.stats(); const g=window.__gaps.slice(5).sort((a,b)=>a-b);
      return {truth:window.__truth, stats:s, noseMax:window.__noseMax, p95gap:g[Math.floor(g.length*0.95)]||0, frames:window.__frames, rest:(s.weights.rest||0)} }""")
    return st

with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required'])
    # 1) Every phrase, 3 voice speeds x (voice with / without word events). Head motion off for pixel-exact nose check.
    PH=[('es',t) for t in ES]+[('es',"Déjame ver... Un momento. Listo, ya lo tengo.")]+[('en',t) for t in EN]
    for tag in ['normal','fast','slow']:
      for mode in ['boundaries','no-boundaries']:
        ctx,p,errs=page_for(b,1280,900,1,{'headMotion':0},tag=tag)
        rows=[]
        for lang,t in PH:
            if tag!='normal' and t.startswith('Déjame'): continue
            st=say(p,t,lang,boundaries=(mode=='boundaries'),measure_nose=True)
            drifts=[abs(x['drift']) for x in st['truth'] if x['drift'] is not None]
            rows.append({'lang':lang,'text':t,'words':len(st['truth']),'drifts':[x['drift'] for x in st['truth']],'meanAbsDrift':round(sum(drifts)/max(1,len(drifts))),'maxAbsDrift':max(drifts or [0]),'noseMaxPixelDiff':st['noseMax'],'fps':st['stats']['render']['fps'],'p95FrameGapMs':round(st['p95gap'],1),'restWeightAfterEnd':round(st['rest'],3),'learnedSpeed':round(st['stats']['sync']['learnedSpeed'],3)})
            print(tag,mode,{k:v for k,v in rows[-1].items() if k!='drifts'}, flush=True)
        R[tag+'/'+mode]=rows; R[tag+'/'+mode+'_errors']=errs
        R['canvas']=p.evaluate("[document.querySelector('canvas.face').width,document.querySelector('canvas.face').height,navigator.hardwareConcurrency]")
        ctx.close()
    # 2) Interruption + consecutive answers, default params
    ctx,p,errs=page_for(b,1280,900,1)
    p.evaluate("window.__voiceCfg.boundaries=false")
    p.fill('textarea', ES[3]+' '+ES[4]+' '+ES[5]); p.click('text=▶ Probar frase'); p.wait_for_timeout(900)
    p.click('text=■ Interrumpir'); p.wait_for_timeout(300)
    w=p.evaluate("window.__axiraAvatar.current.stats().weights")
    R['interrupt']={'restWeight300msAfter':round(w.get('rest',0),3),'speaking':p.evaluate("window.speechSynthesis.speaking")}
    p.click('text=▶ Todas'); p.wait_for_timeout(1500); p.click('text=▶ Probar frase')  # new answer while speaking
    p.wait_for_function("window.speechSynthesis.speaking===false", timeout=20000); p.wait_for_timeout(350)
    w=p.evaluate("window.__axiraAvatar.current.stats()")
    R['consecutive']={'restWeightAfter':round(w['weights'].get('rest',0),3),'utterances':w['sync']['utterances']}
    R['interrupt_errors']=errs; ctx.close()
    # 3) Mobile (390x844 @3x) with 4x CPU throttling, default params
    for name,(vw,vh,dpr,cpu) in {'mobile_4xCPU':(390,844,3,4),'desktop':(1280,900,1,1)}.items():
        ctx,p,errs=page_for(b,vw,vh,dpr)
        cdp=ctx.new_cdp_session(p); cdp.send('Emulation.setCPUThrottlingRate',{'rate':cpu})
        st=say(p,ES[3],'es',boundaries=False)
        R[name]={'fps':st['stats']['render']['fps'],'p95FrameGapMs':round(st['p95gap'],1),'frames':st['frames'],'errors':errs}
        print(name,R[name],flush=True); ctx.close()
    b.close()
json.dump(R,open(OUT+'/results.json','w'),indent=1,ensure_ascii=False)
print('INTERRUPT',R['interrupt'],'CONSEC',R['consecutive'])
