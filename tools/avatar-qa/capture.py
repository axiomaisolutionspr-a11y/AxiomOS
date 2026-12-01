import json, hashlib, base64, io, os, subprocess
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw, ImageFont
T=hashlib.sha256(b'axiomos-crm:localtest').hexdigest()
TTS={r['text']:r for r in json.load(open('/tmp/axq/tts/index.json')) if r['tag']=='normal'}
PH=[("Mi mamá me preparó una buena comida.","es"),("Pepe pidió papas para preparar un plato.","es"),("Hello, my name is Axira.","en")]
OUT='/tmp/axq/ev'; os.makedirs(OUT,exist_ok=True)
JS="""async ([text, lang, words, dur, handle]) => {
  const face = handle==='old' ? window.__old.current : window.__axiraAvatar.current;
  const c = document.querySelector('canvas'); const frames=[]; const t0=performance.now()+300;
  return await new Promise(res => {
    let started=false, wi=0, ended=false;
    const tick=()=>{ const t=performance.now()-t0;
      if(!started && t>=0){ face.start(text, lang, 1); started=true; }
      while(started && wi<words.length && t>=words[wi].t){ face.boundary(words[wi].i); wi++; }
      if(started && !ended && t>=dur){ face.end(); ended=true; }
      frames.push([t, c.toDataURL('image/jpeg',0.85)]);
      if(t<dur+500) setTimeout(tick, 33.33 - ((performance.now()-t0+300)%33.33)); else res(frames); };
    tick(); }); }"""
def grab(url, handle, cookie=False):
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx=b.new_context(viewport={'width':900,'height':800})
        if cookie: ctx.add_cookies([{'name':'axiomos_crm_session','value':T,'url':'http://localhost:3123'}])
        ctx.add_init_script("Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>8}); try{localStorage.clear()}catch(e){}")
        p=ctx.new_page(); p.goto(url); p.wait_for_timeout(2500)
        res={}
        for text,lang in PH:
            r=TTS[text]; res[text]=p.evaluate(JS,[text,lang,r['words'],r['dur'],handle]); p.wait_for_timeout(300)
        b.close(); return res
old=grab('http://localhost:3124/lab-old','old')
new=grab('http://localhost:3123/prospectos/avatar','new',True)
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',20); small=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',17)
def img(d): return Image.open(io.BytesIO(base64.b64decode(d.split(',')[1]))).convert('RGB').resize((400,480))
k=0; segs=[]
for text,lang in PH:
    r=TTS[text]; fo=old[text]; fn=new[text]; n=min(len(fo),len(fn))
    d=f'{OUT}/seg{k}'; os.makedirs(d,exist_ok=True)
    for j in range(n):
        t=fn[j][0]; cur=[w['w'] for w in r['words'] if w['t']<=t]; word=cur[-1] if (cur and t<r['dur']) else ''
        fr=Image.new('RGB',(820,560),(12,16,32)); fr.paste(img(fo[j][1]),(5,40)); fr.paste(img(fn[j][1]),(415,40))
        g=ImageDraw.Draw(fr); g.text((10,8),'ANTES (PR #146)',font=font,fill=(255,140,140)); g.text((420,8),'DESPUÉS (motor v2)',font=font,fill=(130,255,170))
        g.text((10,526),f'{text}',font=small,fill=(230,230,240)); g.text((640,526),f'▶ {word}',font=font,fill=(255,230,120))
        fr.save(f'{d}/{j:04d}.png')
    # audio delayed so word times line up with frames (t=0 at frame where t crosses 0)
    j0=next(j for j in range(n) if fn[j][0]>=0)
    delay=int(j0*1000/30)
    subprocess.run(['ffmpeg','-y','-loglevel','error','-framerate','30','-i',f'{d}/%04d.png','-i',r['wav'],'-filter_complex',f'[1:a]adelay={delay}|{delay},apad[a]','-map','0:v','-map','[a]','-shortest','-c:v','libx264','-pix_fmt','yuv420p','-preset','veryfast','-c:a','aac',f'{d}.mp4'],check=True)
    segs.append(f'{d}.mp4'); k+=1
open(f'{OUT}/list.txt','w').write(''.join(f"file '{s}'\n" for s in segs))
subprocess.run(['ffmpeg','-y','-loglevel','error','-f','concat','-safe','0','-i',f'{OUT}/list.txt','-c','copy',f'{OUT}/antes_despues.mp4'],check=True)
# slow motion 0.25x (video only) + gif
subprocess.run(['ffmpeg','-y','-loglevel','error','-i',f'{OUT}/antes_despues.mp4','-filter:v','setpts=4*PTS','-an','-c:v','libx264','-pix_fmt','yuv420p','-preset','veryfast',f'{OUT}/antes_despues_camara_lenta.mp4'],check=True)
subprocess.run(['ffmpeg','-y','-loglevel','error','-i',f'{OUT}/seg1.mp4','-vf','setpts=3*PTS,fps=15,scale=620:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse','-an',f'{OUT}/pepe_camara_lenta.gif'],check=True)
print('ok', [ (t,len(old[t]),len(new[t])) for t,_ in PH])
