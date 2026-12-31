from katalog import ROOT, ASSET, installed, EXE
import zipfile

files = ['katalog.py','Katalog Multi Akun.cmd','Browser Katalog Multi Akun.cmd',
         'Katalog Grafis Kompatibel.cmd','README.md']
files += ['browser/'+f for f in ('accounts.py','identity-preload.cjs','identity.cjs',
    'index.html','login.cjs','logout.cjs','main.cjs','package.json','preload.cjs','scan.cjs','ui.js')]
dist = (ROOT/EXE).parent
assert (dist/'electron.exe').is_file()
assert (dist/'version').read_text().strip()==__import__('json').loads((ROOT/'browser/package.json').read_text())['dependencies']['electron']
with zipfile.ZipFile(ROOT/ASSET,'w',zipfile.ZIP_DEFLATED,compresslevel=4) as z:
    for file in files:
        z.write(ROOT/file,file)
    for p in dist.rglob('*'):
        if p.is_file() and p.suffix.lower() in ('.exe','.bin','.dll','.pak','.dat','.json','.asar','.html') or p.is_file() and p.name in ('LICENSE','version'):
            z.write(p,p.relative_to(ROOT))
print(ASSET,installed(ROOT))
