import json,sys; sys.path.insert(0,'/tmp/axq'); import tts
ES=["Buenos días, mi nombre es Axira.","Bienvenido a AxiomAI Solutions.","¿En qué puedo ayudarte hoy?","Podemos automatizar las operaciones de tu negocio.","Muchísimas gracias por comunicarte con nosotros.","Permíteme verificar esa información.","Mi mamá me preparó una buena comida.","Pepe pidió papas para preparar un plato.","Uno, dos, tres, cuatro, cinco."]
EN=["Hello, my name is Axira.","Welcome to AxiomAI Solutions.","How may I help you today?","Thank you for contacting our company.","Please give me a moment to verify your information."]
out=[]
for rate,tag in [(175,'normal'),(230,'fast'),(130,'slow')]:
  for lang,lst,v in [('es',ES,'es-419'),('en',EN,'en-us')]:
    for k,t in enumerate(lst):
        f=f'/tmp/axq/tts/{tag}_{lang}{k}.wav'; r=tts.synth(t,v,rate,f); r.update(text=t,lang=lang,tag=tag,wav=f); out.append(r)
json.dump(out,open('/tmp/axq/tts/index.json','w'),ensure_ascii=False,indent=0)
print(len(out))
