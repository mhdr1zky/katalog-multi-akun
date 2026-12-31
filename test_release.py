import json, tempfile, zipfile, hashlib
from katalog import ROOT, ASSET, installed, select, stage, Path, EXE, version

with tempfile.TemporaryDirectory() as tmp:
    base = Path(tmp)
    (base/'browser').mkdir()
    (base/'browser/package.json').write_text('{"version":"0.9.9"}')
    file = ROOT/ASSET
    name = installed(ROOT)
    with zipfile.ZipFile(file) as z:
        assert not any(n.endswith(('.log','.sqlite','.env')) for n in z.namelist())
    try:
        stage(base,file,'sha256:bad',name)
        raise AssertionError()
    except ValueError:
        assert select(base)==base
    with file.open('rb') as f:
        digest='sha256:'+hashlib.file_digest(f,'sha256').hexdigest()
    stage(base,file,digest,name)
    assert installed(select(base))==name
    assert (select(base)/EXE).stat().st_size==(ROOT/EXE).stat().st_size
    stage(base,file,digest,'0.9.10')
    assert installed(select(base))==name
    print('OK',name,digest)
