"""Opens a page of this computer in Firefox without a window and waits. Usage: python3 firefox.py <url> <seconds> [0|1: switch WebGPU on]"""
import json, subprocess, sys, time, urllib.request as u
url, sec, on = sys.argv[1], float(sys.argv[2]), len(sys.argv) > 3 and sys.argv[3] == '1'; g = subprocess.Popen(['geckodriver', '--port', '4455'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(2)
def call(m, p, b=None): r = u.Request('http://127.0.0.1:4455'+p, method=m, data=None if b is None else json.dumps(b).encode(), headers={'content-type': 'application/json'}); return json.loads(u.urlopen(r, timeout=120).read())['value']
prefs = {'dom.webgpu.enabled': True, 'gfx.webgpu.ignore-blocklist': True} if on else {}; s = None
try:
    v = call('POST', '/session', {'capabilities': {'alwaysMatch': {'moz:firefoxOptions': {'args': ['-headless'], 'prefs': prefs}}}}); s = v['sessionId']; print(v['capabilities']['browserName'], v['capabilities']['browserVersion'], flush=True); call('POST', f'/session/{s}/url', {'url': url}); js = lambda c: call('POST', f'/session/{s}/execute/async', {'script': c, 'args': []})
    call('POST', f'/session/{s}/timeouts', {'script': 60000}); print(js("const d=arguments[0];(async()=>{if(!navigator.gpu)return 'no navigator.gpu';const a=await navigator.gpu.requestAdapter();if(!a)return 'no adapter';return JSON.stringify([a.info.vendor,a.info.architecture,a.info.description,a.limits.maxStorageBufferBindingSize,a.limits.maxBufferSize,a.limits.maxStorageBuffersPerShaderStage])})().then(d,e=>d('error '+e.message))"), flush=True)
    t = time.time(); last = ''
    while time.time()-t < sec:
        x = js("arguments[0]((document.getElementById('now')||{}).textContent||'')")
        if x != last: last = x; print(time.strftime('%T'), x, flush=True)
        if x.startswith(('Pronto', 'Erro')): break
        time.sleep(2)
finally:
    if s:
        try: call('DELETE', f'/session/{s}')
        except Exception: pass
    g.terminate()
