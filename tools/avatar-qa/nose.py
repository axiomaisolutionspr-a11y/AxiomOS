import hashlib, json, base64, io
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops
T=hashlib.sha256(b'axiomos-crm:localtest').hexdigest()
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx=b.new_context(viewport={'width':1280,'height':900})
    ctx.add_cookies([{'name':'axiomos_crm_session','value':T,'url':'http://localhost:3123'}])
    ctx.add_init_script("localStorage.setItem('avatar-engine:axira:params', JSON.stringify({headMotion:0}))")
    p=ctx.new_page(); p.goto('http://localhost:3123/prospectos/avatar'); p.wait_for_selector('canvas[data-avatar-mode=live]'); p.wait_for_timeout(800)
    grab=lambda: Image.open(io.BytesIO(base64.b64decode(p.evaluate("document.querySelector('canvas.face').toDataURL('image/png')").split(',')[1]))).convert('RGB')
    a=grab(); print(p.evaluate("JSON.stringify(window.__axiraAvatar.current.params())"))
    p.evaluate("window.__axiraAvatar.current.start('Mamá papá ahora','es',1)"); p.wait_for_timeout(500); c=grab()
    d=ImageChops.difference(a,c).convert('L'); bb=d.point(lambda v:255 if v>12 else 0).getbbox(); print('changed bbox',bb)
    a.save('/tmp/axq/out/a.png'); c.save('/tmp/axq/out/c.png'); d.point(lambda v:min(255,v*4)).save('/tmp/axq/out/diff.png')
    b.close()
