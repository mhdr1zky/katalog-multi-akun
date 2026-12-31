import json, sqlite3, sys, os, uuid, re
import time
from pathlib import Path

ROUTES = ('Beranda','Negosiasi','Pesanan','Produk','Kompetisi','Pengaturan')
VERSION = 'KatalogMultiAkun/1'


def profiles(db):
    sql = """SELECT akun.id,nama,email,awal,pantau,isi,waktu FROM akun
             LEFT JOIN kontak USING(id) LEFT JOIN preferensi USING(id)
             LEFT JOIN catatan USING(id) ORDER BY unik"""
    return [dict(id=i,name=n,email=e or '',start=s or 'Beranda',watch=w!=0,note=text or '',updated=stamp or 0)
            for i,n,e,s,w,text,stamp in db.execute(sql)]


def write_note(db,key,text,stamp):
    if not isinstance(text,str) or len(text)>2000 or type(stamp)!=int or not 0<=stamp<=253402300799999:
        raise ValueError()
    db.execute('INSERT OR REPLACE INTO catatan VALUES(?,?,?)',(key,text,stamp))


def validate(row):
    fields={'id','name','email','start','watch'}
    if not isinstance(row,dict) or set(row) not in (fields,fields|{'note','updated'}):
        raise ValueError()
    if not re.fullmatch('[a-f0-9]{32}',row['id']) or type(row['watch']) is not bool:
        raise ValueError()
    if row['start'] not in ROUTES or not isinstance(row['email'],str):
        raise ValueError()
    row['name']=' '.join(row['name'].split())
    row['email']=row['email'].strip()
    if not 1<=len(row['name'])<=50 or len(row['email'])>254:
        raise ValueError()
    if row['email'] and not re.fullmatch(r'[^@\s]+@[^@\s]+',row['email']):
        raise ValueError()


def process(db,data):
    db.execute('CREATE TABLE IF NOT EXISTS akun(id TEXT PRIMARY KEY,nama TEXT,unik TEXT UNIQUE)')
    db.execute('CREATE TABLE IF NOT EXISTS kontak(id TEXT PRIMARY KEY,email TEXT UNIQUE COLLATE NOCASE)')
    db.execute('CREATE TABLE IF NOT EXISTS preferensi(id TEXT PRIMARY KEY,awal TEXT,pantau INTEGER)')
    db.execute('CREATE TABLE IF NOT EXISTS autofill(id TEXT PRIMARY KEY, secret TEXT NOT NULL)')
    db.execute('CREATE TABLE IF NOT EXISTS catatan(id TEXT PRIMARY KEY, isi TEXT NOT NULL, waktu INTEGER NOT NULL)')
    if data and data.get('op')=='vault':
        return dict(db.execute('SELECT id,secret FROM autofill'))
    if not data:
        return profiles(db)
    op=data.get('op','add')
    with db:
        db.execute('BEGIN IMMEDIATE')
        old={r['id']:r for r in profiles(db)}
        if op=='note':
            key=data['id']
            if key not in old or data['updated']!=old[key]['updated']:
                raise ValueError()
            write_note(db,key,data['note'],time.time_ns()//1000000)
            return profiles(db)
        if op in ('preview','restore'):
            pack=data['pack']
            if pack['format']!=VERSION or not isinstance(pack['accounts'],list) or not 1<=len(pack['accounts'])<=1000:
                raise ValueError()
            rows=pack['accounts']
        elif op=='edit':
            rows=[data['row']]
            if rows[0]['id'] not in old:
                raise ValueError()
        elif op=='add':
            rows=[dict(id=uuid.uuid4().hex,name=data['name'],email=data.get('email',''),start='Beranda',watch=True)]
        else:
            raise ValueError()
        seen=set()
        for r in rows:
            validate(r)
            i=r['id']
            if i in seen:
                raise ValueError()
            seen.add(i)
            if op in ('restore','preview') and i in old and old[i]['email'].casefold()!=r['email'].casefold():
                raise ValueError()
            db.execute('INSERT INTO akun VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET nama=excluded.nama,unik=excluded.unik',
                       (i,r['name'],r['name'].casefold()))
            db.execute('DELETE FROM kontak WHERE id=?',(i,))
            if r['email']:
                db.execute('INSERT INTO kontak VALUES(?,?)',(i,r['email']))
            db.execute('INSERT OR REPLACE INTO preferensi VALUES(?,?,?)',(i,r['start'],int(r['watch'])))
            if op in ('preview','restore') and 'note' in r:
                write_note(db,i,r['note'],r['updated'])
            if op=='edit':
                if data.get('forget') or old[i]['email'].casefold()!=r['email'].casefold():
                    db.execute('DELETE FROM autofill WHERE id=?',(i,))
                if data.get('encrypted') and r['email']:
                    db.execute('INSERT OR REPLACE INTO autofill VALUES(?,?)',(i,data['encrypted']))
        if op=='preview':
            db.rollback()
            return dict(new=len(seen-old.keys()),updated=len(seen & old.keys()),names=[r['name'] for r in rows[:8]])
    return profiles(db)


if __name__=='__main__':
    root=Path(os.environ['LOCALAPPDATA'])/'KatalogNego'
    root.mkdir(exist_ok=True)
    db=sqlite3.connect(root/'akun.sqlite')
    print(json.dumps(process(db,json.load(sys.stdin.buffer))))
