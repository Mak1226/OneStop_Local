#!/usr/bin/env python3
"""Assemble offline web bundles for the OneStop Local apps.

out/<name>/index.html plus everything it loads, with React, Babel, icons and the
Inter font served from local files instead of CDNs."""
import os, re, shutil, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bundle_patches, ui_patches

SRC = sys.argv[1]          # project/ folder read from the canvas
VEND = sys.argv[2]         # vendor-src folder (npm packages)
OUT = sys.argv[3]
CLEAN = '--with-demo-data' not in sys.argv   # presentation build: no sample data
HERE = os.path.dirname(os.path.abspath(__file__))
DS = '_ds/nocturne-b70afbab-3dde-47a6-a8fb-decf02356511'

PAGES = {
    'customer': 'OneStop Local Customer App.dc.html',
    'business': 'OneStop Local Business App.dc.html',
    'admin': 'OneStop Local Admin.dc.html',
}
TITLES = {'customer': 'OneStop Local', 'business': 'OneStop Local for Business', 'admin': 'OneStop Local Admin'}

RESOURCES = (
    '<script>window.__resources={'
    '"https://unpkg.com/react@18.3.1/umd/react.production.min.js":"vendor/react.production.min.js",'
    '"https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js":"vendor/react-dom.production.min.js",'
    '"https://unpkg.com/@babel/standalone@7.29.0/babel.min.js":"vendor/babel.min.js"};</script>'
)

FONT_CSS = ''.join(
    "@font-face{font-family:'Inter';font-style:normal;font-display:swap;font-weight:%d;"
    "src:url('../../vendor/inter/inter-latin-%d-normal.woff2') format('woff2')}\n" % (w, w)
    for w in (400, 500, 600, 700)
)

def cp(src, dst):
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    shutil.copyfile(src, dst)

def build(name, app_mode):
    out = os.path.join(OUT, name)
    if os.path.exists(out):
        shutil.rmtree(out)
    os.makedirs(out)
    html = open(os.path.join(SRC, PAGES[name]), encoding='utf-8').read()

    # icons from local copies
    for kind in ('regular', 'fill'):
        url = 'https://unpkg.com/@phosphor-icons/web@2.1.1/src/%s/style.css' % kind
        assert url in html, (name, url)
        html = html.replace(url, 'vendor/phosphor/%s/style.css' % kind)
    assert 'unpkg.com' not in html and 'cdn.' not in html, name

    head_extra = ['<title>%s</title>' % TITLES[name], '<meta name="theme-color" content="#161826">', RESOURCES]
    if app_mode:
        head_extra.append('<script src="./osl-native.js"></script>')
        head_extra.append('<script src="./osl-gate.js"></script>')
        head_extra.append('<style>html,body{-webkit-tap-highlight-color:transparent;overscroll-behavior-y:none}'
                          'button,label{-webkit-user-select:none;user-select:none}</style>')
    marker = '<script src="./support.js"></script>'
    assert html.count(marker) == 1, name
    html = html.replace(marker, '\n'.join(head_extra) + '\n' + marker, 1)
    if app_mode:
        html = html.replace('<meta name="viewport" content="width=device-width, initial-scale=1">',
                            '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">')
    html = html.replace('<html>', '<html lang="en">', 1)
    if CLEAN:
        html = bundle_patches.clean_page(name, html)
    html = bundle_patches.required_marks(name, html)
    html = ui_patches.apply(name, html)
    open(os.path.join(out, 'index.html'), 'w', encoding='utf-8').write(html)

    bundle_patches.write_runtime(SRC, out)
    bundle_patches.write_store(SRC, out)
    bundle_patches.session_store(os.path.join(out, 'onestop-store.js'))
    if CLEAN:
        bundle_patches.clean_store(os.path.join(out, 'onestop-store.js'))
        bundle_patches.rules_store(os.path.join(out, 'onestop-store.js'))
    if app_mode:
        cp(os.path.join(HERE, 'osl-native.js'), os.path.join(out, 'osl-native.js'))
        cp(os.path.join(HERE, 'osl-gate.js'), os.path.join(out, 'osl-gate.js'))
    cp(os.path.join(SRC, DS, '_ds_bundle.js'), os.path.join(out, DS, '_ds_bundle.js'))
    css = open(os.path.join(SRC, DS, 'styles.css'), encoding='utf-8').read()
    gf = "@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');"
    assert gf in css
    # _ds/<id>/styles.css -> ../../vendor/inter
    css = css.replace(gf, FONT_CSS)
    os.makedirs(os.path.join(out, DS), exist_ok=True)
    open(os.path.join(out, DS, 'styles.css'), 'w', encoding='utf-8').write(css)

    v = os.path.join(out, 'vendor')
    cp(os.path.join(VEND, 'react-18.3.1/package/umd/react.production.min.js'), os.path.join(v, 'react.production.min.js'))
    cp(os.path.join(VEND, 'react-dom-18.3.1/package/umd/react-dom.production.min.js'), os.path.join(v, 'react-dom.production.min.js'))
    cp(os.path.join(VEND, 'babel-standalone-7.29.0/package/babel.min.js'), os.path.join(v, 'babel.min.js'))
    for kind, base in (('regular', 'Phosphor'), ('fill', 'Phosphor-Fill')):
        d = os.path.join(VEND, 'phosphor-icons-web-2.1.1/package/src', kind)
        style = open(os.path.join(d, 'style.css'), encoding='utf-8').read()
        # keep only woff2 + woff sources (all modern WebViews read woff2)
        style = re.sub(r'src:\s*url\([^;]*;', 'src: url("./%s.woff2") format("woff2"), url("./%s.woff") format("woff");' % (base, base), style, count=1)
        os.makedirs(os.path.join(v, 'phosphor', kind), exist_ok=True)
        open(os.path.join(v, 'phosphor', kind, 'style.css'), 'w', encoding='utf-8').write(style)
        for ext in ('woff2', 'woff'):
            cp(os.path.join(d, '%s.%s' % (base, ext)), os.path.join(v, 'phosphor', kind, '%s.%s' % (base, ext)))
    for w in (400, 500, 600, 700):
        fn = 'inter-latin-%d-normal.woff2' % w
        cp(os.path.join(VEND, 'fontsource-inter-5.1.0/package/files', fn), os.path.join(v, 'inter', fn))
    for lic in (('react-18.3.1/package/LICENSE', 'LICENSE-react.txt'),
                ('react-dom-18.3.1/package/LICENSE', 'LICENSE-react-dom.txt'),
                ('babel-standalone-7.29.0/package/LICENSE', 'LICENSE-babel.txt'),
                ('phosphor-icons-web-2.1.1/package/LICENSE', 'LICENSE-phosphor.txt'),
                ('fontsource-inter-5.1.0/package/LICENSE', 'LICENSE-inter.txt')):
        p = os.path.join(VEND, lic[0])
        if os.path.exists(p):
            cp(p, os.path.join(v, 'licenses', lic[1]))
    print('built', name, sum(len(fs) for _, _, fs in os.walk(out)), 'files')

build('customer', True)
build('business', True)
build('admin', False)
