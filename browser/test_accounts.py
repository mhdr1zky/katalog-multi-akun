import sqlite3
from accounts import process, VERSION
from copy import deepcopy

db=sqlite3.connect(':memory:')
a=process(db,dict(name='A',email='a@example.test'))[0]
b=process(db,dict(name='B'))[1]
a.update(start='Pesanan',watch=False)
before=process(db,dict(op='edit',row=a))
assert before==[a,b]
backup=dict(format=VERSION,accounts=deepcopy(before))
changed=process(db,dict(op='edit',row=dict(a,name='AA',watch=True)))
assert process(db,dict(op='preview',pack=backup))['updated']==2
assert process(db,None)==changed
assert process(db,dict(op='restore',pack=backup))==before
fresh=sqlite3.connect(':memory:')
assert process(fresh,dict(op='restore',pack=backup))==before
assert process(fresh,dict(op='restore',pack=dict(format=VERSION,accounts=[dict(a,name='AAA')])))==[dict(a,name='AAA'),b]
for bad in (dict(b,name='A1'),dict(b,start='https://example.test'),dict(b,email='wrong@example.test'),dict(b,watch=1),dict(b,id='../'),dict(b,password='test')):
    try:
        process(db,dict(op='restore',pack=dict(format=VERSION,accounts=[dict(a,name='A1'),bad])))
        raise AssertionError()
    except (sqlite3.IntegrityError,ValueError):
        assert process(db,None)==before
print('OK - restore, preview, rollback, conflicts')
text='Menunggu balasan\nCek Jumat • EP-123'
saved=process(db,dict(op='note',id=a['id'],updated=0,note=text))
assert saved[0]['note']==text and saved[0]['updated'] and not saved[1]['note']
legacy={k:v for k,v in a.items() if k not in ('note','updated')}
assert process(db,dict(op='restore',pack=dict(format=VERSION,accounts=[legacy])))==saved
assert process(db,dict(op='edit',row=dict(legacy,name='AA')))[0]['note']==text
for stamp,note in [(0,'stale'),(saved[0]['updated'],'X'*2001)]:
    try:
        process(db,dict(op='note',id=a['id'],updated=stamp,note=note))
        raise AssertionError()
    except ValueError:
        assert process(db,None)[0]['note']==text
assert process(db,dict(op='note',id=a['id'],updated=saved[0]['updated'],note=''))[0]['note']==''
assert process(db,dict(op='restore',pack=dict(format=VERSION,accounts=saved)))==saved
print('OK - catatan per profil, backup lama, ubah nama, hapus dan restore')
