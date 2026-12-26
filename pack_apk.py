"""Compile, package, align, sign, and verify Android APK (dist-v3.1/F50-Multilink.apk).
Signing credentials are read from environment variables (F50_KEYSTORE, F50_KEY_ALIAS, F50_KS_PASS, F50_KEY_PASS).
If unset, a local throwaway signing key is created in work/local-debug.jks (gitignored).
"""
from pathlib import Path
import subprocess, os, shutil, zipfile, struct, zlib, secrets

root = Path(__file__).resolve().parent
dist = root / 'dist-v3.1'
android_dir = root / 'android'
tools = root / 'work' / 'android-tools'
jdk = Path(os.environ.get('JAVA_HOME') or (tools / 'jdk'))
sdk = Path(os.environ.get('ANDROID_HOME') or os.environ.get('ANDROID_SDK_ROOT') or (tools / 'sdk'))
bt_root = sdk / 'build-tools'
bt = sorted(bt_root.iterdir())[-1] if bt_root.is_dir() else (bt_root / '34.0.0')
android_jar = sdk / 'platforms' / 'android-34' / 'android.jar'
stage = root / 'work' / 'apk-build'
if stage.exists():
    shutil.rmtree(stage)
stage.mkdir(parents=True)

def make_icon_png(size):
    def chunk(tag, s):
        return struct.pack('>I', len(s)) + tag + s + struct.pack('>I', zlib.crc32(tag + s))
    def pixel(x, y):
        x, y = (x + 0.5) * 64 / size, (y + 0.5) * 64 / size
        if max(0, abs(x - 32) - 16) ** 2 + max(0, abs(y - 32) - 16) ** 2 > 256:
            return bytes(4)
        for a, b in [(15, 34), (26, 22), (37, 15), (48, 27)]:
            if (x - a) ** 2 + max(0, b - y, y - 44) ** 2 < 13:
                return bytes([255, 255, 255, 255])
        return bytes([6, int(196 - 0.67 * y), int(170 - 0.56 * y), 255])
    data = b''.join(b'\0' + b''.join(pixel(x, y) for x in range(size)) for y in range(size))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>2I5B', size, size, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(data)) + chunk(b'IEND', b'')

# Ensure legacy PNG mipmaps exist for Android 7.x (API 24-25) alongside API 26+ adaptive icon
for folder, sz in [('mipmap-xhdpi', 96), ('mipmap-xxhdpi', 144)]:
    d = android_dir / 'res' / folder
    d.mkdir(parents=True, exist_ok=True)
    (d / 'ic_launcher.png').write_bytes(make_icon_png(sz))

env = os.environ.copy()
env['JAVA_HOME'] = str(jdk)
env['ANDROID_HOME'] = str(sdk)
env['PATH'] = str(jdk / 'bin') + os.pathsep + env.get('PATH', '')

is_win = os.name == 'nt'
exe = lambda base, win_ext='.exe': base + (win_ext if is_win else '')

def run(cmd, cwd=None):
    print('>', Path(cmd[0]).name)
    subprocess.run([str(x) for x in cmd], cwd=cwd or root, env=env, check=True)

html_path = dist / 'F50-Multilink.html'
assert html_path.exists(), 'Run build.py first'

# 1. Compile Android resources with aapt2
res_zip = stage / 'res.zip'
run([bt / exe('aapt2'), 'compile', '--dir', android_dir / 'res', '-o', res_zip])

# 2. Link resources into base APK + generate R.java
gen_dir = stage / 'gen'
gen_dir.mkdir()
base_apk = stage / 'base.apk'
run([
    bt / exe('aapt2'), 'link',
    '-I', android_jar,
    '--manifest', android_dir / 'AndroidManifest.xml',
    '--java', gen_dir,
    '--auto-add-overlay',
    '-o', base_apk,
    res_zip
])

# 3. Compile Java sources (Java 11 bytecode -> Android API 24+ via d8)
classes_dir = stage / 'classes'
classes_dir.mkdir()
java_files = list((android_dir / 'java').rglob('*.java')) + list(gen_dir.rglob('*.java'))
run([
    jdk / 'bin' / exe('javac'),
    '-encoding', 'UTF-8',
    '--release', '11',
    '-cp', android_jar,
    '-d', classes_dir,
    *java_files
])

# 4. Convert .class files to classes.dex using d8
dex_dir = stage / 'dex'
dex_dir.mkdir()
class_files = list(classes_dir.rglob('*.class'))
run([
    bt / exe('d8', '.bat'),
    '--min-api', '24',
    '--lib', android_jar,
    '--output', dex_dir,
    *class_files
])
assert (dex_dir / 'classes.dex').exists(), 'classes.dex not produced'

# 5. Merge classes.dex and assets/app.html into unsigned APK
unsigned_apk = stage / 'unsigned.apk'
shutil.copy2(base_apk, unsigned_apk)
with zipfile.ZipFile(unsigned_apk, 'a', compression=zipfile.ZIP_DEFLATED) as zf:
    zf.write(dex_dir / 'classes.dex', 'classes.dex')
    zf.write(html_path, 'assets/app.html')

# 6. Zipalign on 4-byte boundary
aligned_apk = stage / 'aligned.apk'
run([bt / exe('zipalign'), '-f', '-p', '4', unsigned_apk, aligned_apk])

# 7. Sign APK using env-supplied keystore or an ephemeral local key in work/ (never committed)
ks_env = os.environ.get('F50_KEYSTORE')
if ks_env:
    ks = Path(ks_env)
    ks_alias = os.environ.get('F50_KEY_ALIAS', 'f50link')
    ks_pass = os.environ['F50_KS_PASS']
    key_pass = os.environ.get('F50_KEY_PASS', ks_pass)
else:
    ks = root / 'work' / 'local-debug.jks'
    pass_file = root / 'work' / 'local-debug.pass'
    ks_alias = 'f50multilink'
    if not ks.exists():
        ks_pass = secrets.token_urlsafe(18)
        pass_file.write_text(ks_pass, 'utf-8')
        run([
            jdk / 'bin' / exe('keytool'), '-genkeypair',
            '-keystore', ks,
            '-alias', ks_alias,
            '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000',
            '-storepass', ks_pass, '-keypass', ks_pass,
            '-dname', 'CN=F50 Multilink Local, O=OpenSource, L=Local, C=CN'
        ])
    else:
        ks_pass = pass_file.read_text('utf-8').strip()
    key_pass = ks_pass

final_apk = dist / 'F50-Multilink.apk'
run([
    bt / exe('apksigner', '.bat'), 'sign',
    '--ks', ks,
    '--ks-key-alias', ks_alias,
    '--ks-pass', 'pass:' + ks_pass,
    '--key-pass', 'pass:' + key_pass,
    '--v1-signing-enabled', 'true',
    '--v2-signing-enabled', 'true',
    '--v3-signing-enabled', 'true',
    '--out', final_apk,
    aligned_apk
])

# Clean stray idsig if created
idsig = final_apk.with_suffix('.apk.idsig')
if idsig.exists():
    idsig.unlink()

# 8. Verify APK signature
run([bt / exe('apksigner', '.bat'), 'verify', '--verbose', final_apk])
print(f'SUCCESS: Built and verified {final_apk} ({final_apk.stat().st_size} bytes)')
