"""Build single-file F50-Multilink.html for dist-v3.2 (zero secrets, multi-model OpenWrt + PassWall 2).
Pass --local-policies only for personal local builds if you placed a gitignored src/policies.local.js.
"""
from pathlib import Path
import shutil, sys

root = Path(__file__).resolve().parent
src = root / 'src'
dist = root / 'dist-v3.2'
dist.mkdir(exist_ok=True)
(dist / 'Windows').mkdir(exist_ok=True)

for item in (root / 'vendor' / 'WebView2').iterdir():
    if item.suffix in ('.dll', '.txt') and not (dist / 'Windows' / item.name).exists():
        shutil.copy2(item, dist / 'Windows' / item.name)

use_local_policies = '--local-policies' in sys.argv and (src / 'policies.local.js').is_file()
policies_file = 'policies.local.js' if use_local_policies else 'policies.js'

html = (src / 'index.html').read_text('utf-8')
replacements = [
    ('/*STYLE*/', 'style.css'),
    ('<!--DEVICE-->', 'device.svg'),
    ('/*NODETOOLS*/', 'node-tools.js'),
    ('/*POLICIES*/', policies_file),
    ('/*ROUTING*/', 'routing.js'),
    ('/*F50API*/', 'f50api.js'),
    ('/*CENTER*/', 'center.js'),
    ('/*APP*/', 'app.js'),
]
for key, name in replacements:
    assert html.count(key) == 1, f'Missing placeholder {key}'
    part = (src / name).read_text('utf-8')
    if name == 'policies.local.js':
        base = (src / 'policies.js').read_text('utf-8')
        assert part.count('const Policies =') == 1
        part = base + '\n' + part.replace('const Policies =', 'const personalPolicies =') + '\nObject.assign(Policies, personalPolicies);'
    html = html.replace(key, part)

out_html = dist / 'F50-Multilink.html'
out_html.write_text(html, 'utf-8', newline='\n')
print(f'Built {out_html} ({len(html.encode("utf-8"))} bytes, policies={policies_file})')
