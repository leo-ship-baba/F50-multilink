"""Build the optional F50 Link storage components with a local Go toolchain."""
from pathlib import Path
import os, subprocess, shutil, hashlib, tarfile, json
base = Path(__file__).resolve().parent
source = base/'vault'
dist = base/'dist-v3.1'
work = base/'work/storage-build'
sdk = work/'go/bin/go.exe'
go = str(sdk) if sdk.is_file() else shutil.which("go")
if not go:
    raise SystemExit("Go 1.26.12+ required, e.g. work/storage-build/go/bin/go.exe")
(work/'tmp').mkdir(parents=True, exist_ok=True)
env = dict(os.environ, GOENV='off', GOTOOLCHAIN='local', CGO_ENABLED='0',
           GOPATH=str(work/'gopath'), GOCACHE=str(work/'cache'), TMP=str(work/'tmp'), TEMP=str(work/'tmp'))
def run(*args, **opts):
    return subprocess.run([go,*args], env={**env,**opts}, cwd=source,
                          stdout=subprocess.PIPE, check=True).stdout.decode('utf-8').strip()
print(run('test','./...'))
print(run('mod','verify'))
for system,arch,f in [('windows','amd64','preview.exe'),('linux','arm64','f50vault')]:
    run('vet','./...',GOOS=system,GOARCH=arch)
    run('build','-trimpath','-ldflags','-s -w','-o',str(work/f),'.',GOOS=system,GOARCH=arch)
router=dist/'路由器端'
router.mkdir(exist_ok=True,parents=True)
shutil.copyfile(work/'preview.exe',dist/'随身空间体验.exe')
shutil.copyfile(work/'f50vault',router/'f50vault')
for f in (source/'router').iterdir():
    if f.is_file(): (router/f.name).write_bytes(f.read_bytes().replace(b'\r\n',b'\n'))
names=['probe.sh','install.sh','f50vault.init','f50vault']
(router/'SHA256SUMS').write_bytes(''.join(hashlib.sha256((router/n).read_bytes()).hexdigest()+'  '+n+'\n' for n in names).encode())
with tarfile.open(dist/'F50-Storage-3.0-arm64.tar.gz','w:gz',format=tarfile.USTAR_FORMAT) as tar:
    for n in names+['部署说明.txt','SHA256SUMS']:
        f=router/n
        info=tar.gettarinfo(str(f),arcname='f50storage/'+n)
        info.mode=0o700 if n in names else 0o600
        with f.open('rb') as fh:tar.addfile(info,fh)
licenses=[Path(run('env','GOROOT'))/'LICENSE']
for mod in json.loads(run('mod','edit','-json'))['Require']:
    licenses.append(Path(run('list','-m','-f','{{.Dir}}',mod['Path']))/'LICENSE')
(dist/'随身空间第三方许可.txt').write_text('\n\n'.join(x.parent.name+'\n'+x.read_text('utf-8') for x in licenses),'utf-8')
print('Storage components built in',dist)
