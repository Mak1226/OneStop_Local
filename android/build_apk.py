#!/usr/bin/env python3
"""Build the OneStop Local Customer and Business APKs without Gradle.

Toolchain: aapt2 (resources + manifest), javac (JDK) against android.jar, D8 (dex), apksigner (v1+v2+v3).
Usage: build_apk.py <tools dir> <web bundles dir> <icons dir> <out dir> <keystore> <storepass>

Optional environment variables (never commit their values):
  ONESTOP_APP_KEY   app key the server checks (same value as the server's ONESTOP_APP_KEY); also read from keys/app-key.txt
  ONESTOP_SERVER    built-in server address, e.g. https://name.up.railway.app (default: the team laptop on Tailscale)
"""
import os, re, shutil, subprocess, sys, zipfile, glob
from PIL import Image

TOOLS, WEB, ICONS, OUT, KS, PASS = sys.argv[1:7]
HERE = os.path.dirname(os.path.abspath(__file__))
ANDROID_JAR = os.path.join(TOOLS, 'android-34.jar')
AAPT2 = os.path.join(TOOLS, 'aaptjs3-2.0.2/package/bin/x64/linux/aapt2')
D8_JAR = os.path.join(TOOLS, 'bundletool-all-1.17.2.jar')
APKSIGNER = os.path.join(TOOLS, 'apksigner.jar')
VERSION_CODE, VERSION_NAME = '11', '1.10'

KEY_FILE = os.path.join(HERE, '..', 'keys', 'app-key.txt')
APP_KEY = os.environ.get('ONESTOP_APP_KEY', '').strip() or \
    (open(KEY_FILE, encoding='utf-8').read().strip() if os.path.exists(KEY_FILE) else '')
if APP_KEY and not re.fullmatch(r'[A-Za-z0-9_-]{24,200}', APP_KEY) or APP_KEY.startswith('__'):
    raise SystemExit('ONESTOP_APP_KEY must be 24+ letters, digits, - or _ (and not start with __).')
SERVER = os.environ.get('ONESTOP_SERVER', '').strip().rstrip('/')
if SERVER and not re.fullmatch(r'https?://[A-Za-z0-9.-]+(:\d+)?', SERVER):
    raise SystemExit('ONESTOP_SERVER must look like https://name.up.railway.app')
print('App key:', 'built in' if APP_KEY else 'none (server must not require one)', '· Built-in server:', SERVER or 'http://100.84.148.45:8787')

APPS = {
    'customer': dict(pkg='com.onestoplocal.customer', label='OneStop Local', bg='#161826', provider=True,
                     file='OneStop-Local-Customer.apk'),
    'business': dict(pkg='com.onestoplocal.business', label='OneStop Business', bg='#2b2741', provider=False,
                     file='OneStop-Local-Business.apk'),
}

MANIFEST = '''<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="{pkg}">
    <permission android:name="com.onestoplocal.permission.SHARED_DATA" android:protectionLevel="signature" />
    <uses-permission android:name="com.onestoplocal.permission.SHARED_DATA" />
    <uses-permission android:name="android.permission.INTERNET" />
{queries}
    <application
        android:label="@string/app_name"
        android:icon="@mipmap/ic_launcher"
        android:roundIcon="@mipmap/ic_launcher"
        android:theme="@style/AppTheme"
        android:allowBackup="false"
        android:hardwareAccelerated="true"
        android:usesCleartextTraffic="true">
        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:launchMode="singleTask"
            android:screenOrientation="portrait"
            android:configChanges="orientation|screenSize|screenLayout|smallestScreenSize|keyboard|keyboardHidden|navigation|uiMode|density|fontScale"
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
            <meta-data android:name="android.app.shortcuts" android:resource="@xml/shortcuts" />
        </activity>
{provider}
    </application>
</manifest>
'''
PROVIDER = '''        <provider
            android:name=".DataProvider"
            android:authorities="com.onestoplocal.data"
            android:exported="true"
            android:permission="com.onestoplocal.permission.SHARED_DATA" />'''
QUERIES = '''    <queries>
        <provider android:authorities="com.onestoplocal.data" />
    </queries>'''

STYLES = '''<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme" parent="@android:style/Theme.Material.NoActionBar">
        <item name="android:windowBackground">@color/app_bg</item>
        <item name="android:colorPrimary">@color/app_bg</item>
        <item name="android:colorPrimaryDark">@color/app_bg</item>
        <item name="android:colorAccent">@color/accent</item>
        <item name="android:statusBarColor">@color/app_bg</item>
        <item name="android:navigationBarColor">@color/nav_bg</item>
    </style>
</resources>
'''
STYLES_V31 = '''<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme" parent="@android:style/Theme.Material.NoActionBar">
        <item name="android:windowBackground">@color/app_bg</item>
        <item name="android:colorPrimary">@color/app_bg</item>
        <item name="android:colorPrimaryDark">@color/app_bg</item>
        <item name="android:colorAccent">@color/accent</item>
        <item name="android:statusBarColor">@color/app_bg</item>
        <item name="android:navigationBarColor">@color/nav_bg</item>
        <item name="android:windowSplashScreenBackground">@color/app_bg</item>
    </style>
</resources>
'''
VALUES = '''<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">{label}</string>
    <string name="sc_server">Server address</string>
    <color name="app_bg">#FF161826</color>
    <color name="nav_bg">#FF232532</color>
    <color name="accent">#FF9184D9</color>
    <color name="ic_bg">#FF{bg}</color>
</resources>
'''
ADAPTIVE = '''<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_bg" />
    <foreground android:drawable="@mipmap/ic_launcher_fg" />
</adaptive-icon>
'''
SHORTCUTS = '''<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
    <shortcut android:shortcutId="server" android:enabled="true" android:icon="@mipmap/ic_launcher"
        android:shortcutShortLabel="@string/sc_server" android:shortcutLongLabel="@string/sc_server">
        <intent android:action="android.intent.action.VIEW" android:targetPackage="{pkg}" android:targetClass="{pkg}.MainActivity">
            <extra android:name="osl" android:value="server" />
        </intent>
    </shortcut>
</shortcuts>
'''
DENSITIES = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}


def run(cmd, **kw):
    r = subprocess.run(cmd, capture_output=True, text=True, **kw)
    out = '\n'.join(l for l in (r.stdout + r.stderr).splitlines() if 'JAVA_TOOL_OPTIONS' not in l)
    if r.returncode != 0:
        print(out)
        raise SystemExit('FAILED: ' + ' '.join(cmd[:3]))
    return out


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, 'w', encoding='utf-8').write(text)


def build(name, a):
    work = os.path.join(OUT, 'work', name)
    if os.path.exists(work):
        shutil.rmtree(work)
    os.makedirs(work)
    res = os.path.join(work, 'res')

    # resources
    write(os.path.join(res, 'values', 'values.xml'), VALUES.format(label=a['label'], bg=a['bg'].lstrip('#').upper()))
    write(os.path.join(res, 'values', 'styles.xml'), STYLES)
    write(os.path.join(res, 'values-v31', 'styles.xml'), STYLES_V31)
    write(os.path.join(res, 'mipmap-anydpi-v26', 'ic_launcher.xml'), ADAPTIVE)
    write(os.path.join(res, 'xml', 'shortcuts.xml'), SHORTCUTS.format(pkg=a['pkg']))
    fg = Image.open(os.path.join(ICONS, name + '-fg.png')).convert('RGBA')
    legacy = Image.open(os.path.join(ICONS, name + '-legacy.png')).convert('RGBA')
    for d, k in DENSITIES.items():
        os.makedirs(os.path.join(res, 'mipmap-' + d), exist_ok=True)
        legacy.resize((round(48 * k), round(48 * k)), Image.LANCZOS).save(os.path.join(res, 'mipmap-' + d, 'ic_launcher.png'), optimize=True)
        fg.resize((round(108 * k), round(108 * k)), Image.LANCZOS).save(os.path.join(res, 'mipmap-' + d, 'ic_launcher_fg.png'), optimize=True)

    manifest = MANIFEST.format(pkg=a['pkg'], provider=PROVIDER if a['provider'] else '', queries='' if a['provider'] else QUERIES)
    write(os.path.join(work, 'AndroidManifest.xml'), manifest)

    # assets/www = the web bundle
    shutil.copytree(os.path.join(WEB, name), os.path.join(work, 'assets', 'www'))

    run([AAPT2, 'compile', '--dir', res, '-o', os.path.join(work, 'res.zip')])
    base = os.path.join(work, 'base.apk')
    run([AAPT2, 'link', '-I', ANDROID_JAR, '--manifest', os.path.join(work, 'AndroidManifest.xml'),
         '-A', os.path.join(work, 'assets'), '--min-sdk-version', '24', '--target-sdk-version', '34',
         '--version-code', VERSION_CODE, '--version-name', VERSION_NAME, '-o', base, os.path.join(work, 'res.zip')])

    # Java -> classes -> dex
    srcdir = os.path.join(work, 'java', *a['pkg'].split('.'))
    os.makedirs(srcdir)
    files = ['MainActivity.java', 'AssetClient.java', 'ChromeClient.java', 'BackResult.java', 'NativeBridge.java', 'VersionPoller.java'] \
        + (['DataProvider.java'] if a['provider'] else [])
    for f in files:
        src = open(os.path.join(HERE, 'src', f), encoding='utf-8').read().replace('__PKG__', a['pkg'])
        if f == 'NativeBridge.java':
            if APP_KEY:
                src = src.replace('"__APP_KEY__"', '"' + APP_KEY + '"')
            if SERVER:
                src = src.replace('"http://100.84.148.45:8787"', '"' + SERVER + '"')
        write(os.path.join(srcdir, f), src)
    classes = os.path.join(work, 'classes')
    run(['javac', '--release', '8', '-Xlint:-options', '-encoding', 'UTF-8', '-cp', ANDROID_JAR, '-d', classes]
        + [os.path.join(srcdir, f) for f in files])
    class_files = glob.glob(os.path.join(classes, '**', '*.class'), recursive=True)
    dexdir = os.path.join(work, 'dex')
    os.makedirs(dexdir)
    run(['java', '-cp', D8_JAR, 'com.android.tools.r8.D8', '--release', '--min-api', '24', '--lib', ANDROID_JAR,
         '--output', dexdir] + class_files)

    unsigned = os.path.join(work, 'unsigned.apk')
    shutil.copyfile(base, unsigned)
    with zipfile.ZipFile(unsigned, 'a', compression=zipfile.ZIP_DEFLATED) as z:
        z.write(os.path.join(dexdir, 'classes.dex'), 'classes.dex')

    final = os.path.join(OUT, a['file'])
    run(['java', '-jar', APKSIGNER, 'sign', '--ks', KS, '--ks-pass', 'pass:' + PASS, '--ks-key-alias', 'onestop',
         '--v1-signing-enabled', 'true', '--v2-signing-enabled', 'true', '--v3-signing-enabled', 'true',
         '--min-sdk-version', '24', '--out', final, unsigned])
    print(name, '->', final, os.path.getsize(final) // 1024, 'KB')


os.makedirs(OUT, exist_ok=True)
for n, a in APPS.items():
    build(n, a)
