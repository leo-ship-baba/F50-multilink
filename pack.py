"""Compile Windows x64 F50 Multilink.exe (WebView2 + Per-Monitor DPI v2 + native HttpClient bridge)."""
from build import root, src, dist, out_html
import subprocess, os, sys, struct, zlib, shutil

work = root / 'work'
work.mkdir(exist_ok=True)

def make_icon(size):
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

png = make_icon(128)
(work / 'icon.ico').write_bytes(struct.pack('<3H4B2H2I', 0, 1, 1, 128, 128, 0, 0, 1, 32, len(png), 22) + png)

check = '--check' in sys.argv
out = (work / 'verify') if check else (dist / 'Windows')
out.mkdir(parents=True, exist_ok=True)
if check:
    for f in (dist / 'Windows').glob('*.dll'):
        shutil.copy2(f, out / f.name)

qr = work / 'tools' / 'node_modules' / 'qrcode-generator' / 'dist' / 'qrcode.js'
assert qr.exists(), f'Missing qrcode.js at {qr}. Run: npm ci --prefix work/tools'

csc = os.environ['WINDIR'] + r'\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
exe_path = out / 'F50 Multilink.exe'
args = [
    csc, '/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001',
    '/win32icon:work/icon.ico',
    '/out:' + str(exe_path),
    '/resource:' + str(out_html) + ',mobile',
    '/resource:src/windows.js,windows',
    '/resource:' + str(qr) + ',qr',
    '/r:System.Windows.Forms.dll',
    '/r:System.Drawing.dll',
    '/r:System.Net.Http.dll',
    '/r:System.Web.Extensions.dll',
]
if check:
    args.append('/define:CHECK')
args += ['/r:' + str(f) for f in out.glob('Microsoft.*.dll')]
subprocess.run(args + [str(src / 'Launcher.cs')], cwd=root, check=True)
print(f'Built {exe_path} ({exe_path.stat().st_size} bytes)')

if check:
    log = out / 'check.txt'
    log.unlink(missing_ok=True)
    subprocess.run([str(exe_path)], cwd=out, check=True, timeout=25)
    txt = log.read_text('utf-8-sig').strip()
    print('CHECK OUTPUT:', txt)
    assert txt.startswith('OK ') and 'qr=true' in txt, f'Check failed: {txt}'
