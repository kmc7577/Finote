"""Read name IDs with local FreeType, without exporting or altering any font."""
import base64
import ctypes as ct
import sys
import zlib
from collections import Counter
from pathlib import Path
from inventory import read, write, require, sha


class Name(ct.Structure):
    _fields_=[(k,ct.c_ushort) for k in ['platform','encoding','language','id']]+[
        ('data',ct.c_void_p),('size',ct.c_uint)]


def audit(engine,out):
    ft=ct.CDLL('libfreetype.so.6')
    lib=ct.c_void_p()
    require(ft.FT_Init_FreeType(ct.byref(lib))==0,'FreeType')
    result=[]
    def one(name,data):
        face=ct.c_void_p()
        require(ft.FT_New_Memory_Face(lib,data,ct.c_long(len(data)),ct.c_long(0),ct.byref(face))==0,name)
        fields={}
        for i in range(ft.FT_Get_Sfnt_Name_Count(face)):
            x=Name()
            require(ft.FT_Get_Sfnt_Name(face,i,ct.byref(x))==0,name)
            fields[x.id]=ct.string_at(x.data,x.size).decode('utf-16-be' if x.platform in [0,3] else 'latin1','replace')
        ft.FT_Done_Face(face)
        result.append(dict(파일=name,해시=sha(data),글꼴=fields.get(1,''),저작권고지=bool(fields.get(0)),
                           허락문구=bool(fields.get(13)),허락주소=fields.get(14,'')))
    for p in sorted((engine.parent/'_next/static/media').glob('*.woff2')):
        one(p.name,p.read_bytes())
    body=read(engine/'report-fonts.json')['body']
    data=zlib.decompress(base64.b64decode(body['font']))
    require(len(data)==body['length'],'PDF 크기')
    one('report-fonts.json/body',data)
    ft.FT_Done_FreeType(lib)
    print(Counter(tuple(r.values())[2:] for r in result))
    write(out/'fonts.csv',result)


if __name__=='__main__':
    audit(*map(Path,sys.argv[1:]))
