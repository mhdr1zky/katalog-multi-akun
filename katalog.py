import hashlib, json, os, re, shutil, subprocess, sys, tempfile, zipfile
from pathlib import Path, PureWindowsPath

ROOT = Path(__file__).resolve().parent
REPO = 'mhdr1zky/katalog-multi-akun'
EXE = 'browser/node_modules/electron/dist/electron.exe'
ASSET = 'Katalog-Windows-x64.zip'

def version(v):
    if not re.fullmatch(r'(0|[1-9]\d{0,7})(\.(0|[1-9]\d{0,7})){2}', v, re.ASCII):
        raise ValueError('Versi tidak valid')
    return tuple(map(int, v.split('.')))

def installed(folder):
    return json.loads((folder/'browser/package.json').read_text('utf8'))['version']

def select(base):
    try:
        name = (base/'updates/current').read_text('ascii')
        if version(name) > version(installed(base)):
            target = base/'updates'/name
            if installed(target)==name and (target/EXE).is_file():
                return target
    except (OSError, ValueError, KeyError):
        pass
    return base

def stage(base, archive, digest, name):
    if version(name) <= version(installed(select(base))):
        return
    with archive.open('rb') as f:
        if 'sha256:'+hashlib.file_digest(f,'sha256').hexdigest()!=digest:
            raise ValueError('Checksum salah')
    updates = base/'updates'
    updates.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=updates) as tmp:
        folder = Path(tmp)/'app'
        with zipfile.ZipFile(archive) as z:
            if sum(i.file_size for i in z.infolist()) > 1200000000:
                raise ValueError()
            for item in z.namelist():
                path = PureWindowsPath(item)
                if path.anchor or ':' in item or any(p.endswith(('.', ' ')) or os.path.isreserved(p) for p in path.parts):
                    raise ValueError()
            z.extractall(folder)
        if installed(folder)!=name or not all((folder/f).is_file() for f in (EXE,'browser/main.cjs','browser/accounts.py','katalog.py')):
            raise ValueError()
        folder.rename(updates/name)
        pointer = Path(tmp)/'current'
        pointer.write_text(name,'ascii')
        pointer.replace(updates/'current')

def check(base):
    gh = shutil.which('gh.exe')
    if not gh:
        return 'Pasang GitHub CLI dan jalankan gh auth login'
    def run(*args):
        return subprocess.check_output([gh,*args],stderr=subprocess.DEVNULL,stdin=subprocess.DEVNULL,
            creationflags=subprocess.CREATE_NO_WINDOW,timeout=300,env={**os.environ,'GH_PROMPT_DISABLED':'1'})
    try:
        release = json.loads(run('api','--hostname','github.com','repos/'+REPO+'/releases/latest'))
        if release['draft'] or release['prerelease']:
            raise ValueError()
        tag = release['tag_name']
        name = tag.removeprefix('v')
        latest = version(name)
        asset = next(a for a in release['assets'] if a['name']==ASSET)
        if latest > version(installed(select(base))):
            with tempfile.TemporaryDirectory() as tmp:
                run('release','download',tag,'-R','github.com/'+REPO,'-p',ASSET,'-D',tmp)
                stage(base, Path(tmp)/ASSET,asset['digest'],name)
        active = installed(select(base))
        return 'Siap v'+active+' saat dibuka lagi' if active!=installed(ROOT) else 'Versi terbaru'
    except subprocess.SubprocessError:
        return 'Periksa koneksi dan gh auth login'
    except (OSError,ValueError,KeyError,TypeError,StopIteration,zipfile.BadZipFile):
        return 'Gagal memverifikasi atau memasang rilis'

if __name__=='__main__':
    if sys.argv[1:2]==['--check']:
        print(check(Path(sys.argv[2])))
    else:
        target = select(ROOT)
        subprocess.Popen([target/EXE,'.',*sys.argv[1:]],cwd=target/'browser',
                         env={**os.environ,'KATALOG_BASE':str(ROOT)})
