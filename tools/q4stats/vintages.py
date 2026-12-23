"""Real time quarterly US volume/price vintages. Runs once with public workbooks."""
import hashlib
import io
import json
import re
import sys
from pathlib import Path
from collect import download

ROOT='https://www.philadelphiafed.org'
SIDS=('rcond','rconnd','rimp','rex','pimp','pcon','p')
def extract(directory):
    import openpyxl
    outputs={}
    for sid in SIDS:
        page=download(ROOT+'/surveys-and-data/real-time-data-research/'+sid).decode()
        href=re.search(r'href="([^"]*/xlsx/'+sid+r'QvQd\.xlsx)',page,re.I)
        if not href:
            print('Missing',sid,flush=True)
            continue
        url=ROOT+href[1]
        body=download(url)
        book=openpyxl.load_workbook(io.BytesIO(body),read_only=True,data_only=True)
        rows=list(book.active.values)
        vintages={}
        for col,heading in enumerate(rows[0]):
            t=re.search(r'(\d\d)Q([14])$',str(heading))
            if not t:continue
            year=int(t[1])+(1900 if int(t[1])>=65 else 2000)
            if not 1980<=year<=2026:continue
            month=(int(t[2])-1)*3
            cutoff=year*12+month
            values={}
            for row in rows[1:]:
                date=re.fullmatch(r'(\d{4}):Q([1234])',str(row[0]))
                if not date:continue
                end=int(date[1])*12+int(date[2])*3
                val=row[col]
                if isinstance(val,(int,float)) and val>0 and end<=cutoff and cutoff-end<27*12:
                    values[end]=val
            vintages[cutoff]={'release':heading,'values':values}
        print(sid,len(vintages),flush=True)
        outputs[sid]=dict(url=url,sha256=hashlib.sha256(body).hexdigest(),vintages=vintages)
        (directory/'vintages.json').write_text(json.dumps(outputs,separators=(',',':')))
if __name__=='__main__':extract(Path(sys.argv[1]))
