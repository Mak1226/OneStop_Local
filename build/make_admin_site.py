#!/usr/bin/env python3
"""Turn the admin bundle into a static website that runs without eval():
the page logic ships as a normal script (admin-logic.js) and the runtime uses it.

Writes:
  <out>/site/        full website (index.html + files) for any static host
  <out>/artifact/    same files, with page.html as body-only content for an Artifact publish
"""
import os, re, shutil, sys

SRC, OUT = sys.argv[1], sys.argv[2]   # SRC = web/admin
site = os.path.join(OUT, 'site')
art = os.path.join(OUT, 'artifact')
for d in (site, art):
    if os.path.exists(d):
        shutil.rmtree(d)
shutil.copytree(SRC, site, ignore=shutil.ignore_patterns('babel.min.js', 'LICENSE-babel.txt'))

html = open(os.path.join(SRC, 'index.html'), encoding='utf-8').read()
# folders starting with '_' are skipped by GitHub Pages and reserved on Artifacts: rename _ds -> ds
shutil.move(os.path.join(site, '_ds'), os.path.join(site, 'ds'))
assert html.count('href="_ds/') + html.count('src="_ds/') == 2
html = html.replace('href="_ds/', 'href="ds/').replace('src="_ds/', 'src="ds/')

# 1) page logic -> plain script
m = re.search(r'<script type="text/x-dc" data-dc-script[^>]*>(.*?)</script>', html, re.S)
assert m, 'no logic script'
logic = m.group(1)
open(os.path.join(site, 'admin-logic.js'), 'w', encoding='utf-8').write(
    '/* OneStop Local Admin page logic, loaded as a normal script so the page needs no eval(). */\n'
    'window.__dcPrecompiled = function (DCLogic, StreamableLogic, React) {\n'
    + logic +
    '\n;return (typeof Component !== "undefined" && Component) || undefined;\n};\n')

# 2) runtime uses the precompiled logic when present
sup = open(os.path.join(SRC, 'support.js'), encoding='utf-8').read()
hook = '  function evalDcLogic(src) {\n'
assert sup.count(hook) == 1
sup = sup.replace(hook, hook + '    if (typeof window.__dcPrecompiled === "function") return window.__dcPrecompiled(StreamableLogic, StreamableLogic, getReact());\n')
open(os.path.join(site, 'support.js'), 'w', encoding='utf-8').write(sup)

# 3) load admin-logic.js before the runtime
marker = '<script src="./support.js"></script>'
assert html.count(marker) == 1
html = html.replace(marker, '<script src="./osl-server-web.js"></script>\n<script src="./osl-native.js"></script>\n<script src="./admin-logic.js"></script>\n' + marker)
HERE2 = os.path.dirname(os.path.abspath(__file__))
for f in ('osl-server-web.js', 'osl-native.js'):
    shutil.copyfile(os.path.join(HERE2, f), os.path.join(site, f))
html = html.replace('<meta name="theme-color" content="#161826">',
                    '<meta name="theme-color" content="#161826">\n<style>:root{color-scheme:dark;background:#161826}</style>')
open(os.path.join(site, 'index.html'), 'w', encoding='utf-8').write(html)

# 4) Artifact copy: body-only page (the publish adds doctype/head/body)
shutil.copytree(site, art)
os.remove(os.path.join(art, 'index.html'))
head = re.search(r'<head>(.*?)</head>', html, re.S).group(1)
body = re.search(r'<body>(.*)</body>', html, re.S).group(1)
head = re.sub(r'<meta charset="utf-8">\s*', '', head)
head = re.sub(r'<meta name="viewport"[^>]*>\s*', '', head)
title = re.search(r'<title>.*?</title>', head).group(0)
head = head.replace(title, '')
page = title + '\n' + head.strip() + '\n' + body.strip() + '\n'
open(os.path.join(art, 'page.html'), 'w', encoding='utf-8').write(page)
print('site files:', sum(len(f) for _, _, f in os.walk(site)), '| artifact page bytes:', len(page))
