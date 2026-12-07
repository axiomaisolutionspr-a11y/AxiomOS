from playwright.sync_api import sync_playwright
import shutil, glob, json, time
plan = json.load(open("/tmp/axh2/plan.json"))
with sync_playwright() as pw:
    b = pw.chromium.launch()
    ctx = b.new_context(viewport={"width": 600, "height": 720}, record_video_dir="/tmp/axh2/vid2", record_video_size={"width": 600, "height": 720})
    p = ctx.new_page()
    p.goto("http://localhost:8765/index.html"); p.wait_for_timeout(2500)
    js = "(" + json.dumps(plan) + ").forEach(s => setTimeout(() => __say(s.text, s.ms), s.at * 1000))"
    p.evaluate(js); p.wait_for_timeout(12000)
    ctx.close(); b.close()
v = sorted(glob.glob("/tmp/axh2/vid2/*.webm"), key=lambda f: __import__('os').path.getmtime(f))[-1]; shutil.copy(v, "/tmp/axh2/demo2.webm"); print(v)
