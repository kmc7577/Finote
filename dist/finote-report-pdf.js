'use strict';
// A short, deterministic PDF renderer for Finote's local report model.
// The PDF contains real selectable text and links; no screenshots or remote user inputs.
const FinoteReportPdf=(()=>{
 const W=595.28,H=841.89,L=40,R=555.28, WIDTH=R-L;
 const te=new TextEncoder(),enc=s=>te.encode(s),parts=(...list)=>{
  const n=list.reduce((x,y)=>x+y.length,0),v=new Uint8Array(n);let p=0;
  for(const b of list){v.set(b,p);p+=b.length;}return v;
 };
 const h2=c=>c.toString(16).toUpperCase().padStart(4,'0');
 const num=x=>Number(x.toFixed(3));
 const sPDF=(s)=>'('+s.replace(/[\\()]/g,c=>'\\'+c).replace(/[\u0000-\u001f\u007f]/g,'')+')';
 const dark='.085 .132 .201',muted='.32 .37 .45',blue='.075 .23 .59',rule='.835 .862 .893',tint='.953 .97 1';
 function cmapOf(buffer){
  const dv=new DataView(buffer.buffer,buffer.byteOffset,buffer.byteLength),m=new Map();
  for(let i=0;i+6<=dv.byteLength;i+=6)m.set(dv.getUint16(i),[dv.getUint16(i+2),dv.getUint16(i+4)]);
  return m;
 }
 function writer(){
  const o=[null],reserve=()=>o.push(null)-1,set=(i,s)=>{o[i]=typeof s==='string'?enc(s):s;return i;};
  const add=s=>set(reserve(),s);
  const stream=(body,attrs='')=>add(parts(enc('<< /Length '+body.length+' '+attrs+' >>\nstream\n'),body,enc('\nendstream')));
  function done(root){
   const list=[enc('%PDF-1.7\n'),new Uint8Array([37,226,227,207,211,10])],off=[0];let at=list[0].length+list[1].length;
   for(let i=1;i<o.length;i++){if(!o[i])throw new Error('uncalculated PDF object');off.push(at);const data=parts(enc(i+' 0 obj\n'),o[i],enc('\nendobj\n'));list.push(data);at+=data.length;}
   const refs=off.slice(1).map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('');
   list.push(enc('xref\n0 '+o.length+'\n0000000000 65535 f \n'+refs+'trailer\n<< /Size '+o.length+' /Root '+root+' 0 R >>\nstartxref\n'+at+'\n%%EOF\n'));
   return parts(...list);
  }
  return {add,reserve,set,stream,done};
 }
 function safeURL(s){try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}}
 function make(model,assets){
  if(!model||typeof model.company!=='string'||!Array.isArray(model.sections))throw new Error('missing-report');
  const writer0=writer(),map=cmapOf(assets.metrics),used=new Map(),headerMap=assets.heading?cmapOf(assets.heading.metrics):null,headUsed=new Map();
  const char=c=>{const k=c.codePointAt(0);return k<=0xffff?k:63;};
  const fallback=map.get(63)??[0,500];
  const textCode=(s,header=false)=>[...String(s??'').normalize('NFC')].map(c=>{
   const font=header&&headerMap?headerMap:map, record=font===map?used:headUsed;
   const code=char(c),v=font.get(code)??font.get(63)??fallback;record.set(code,v);return h2(code);
  }).join('');
  const supportsHeading=(s)=>!!headerMap&&[...String(s??'').normalize('NFC')].every(c=>headerMap.has(char(c)));
  const width=(s,z,header=false)=>{
   const font=header&&supportsHeading(s)?headerMap:map,def=font.get(63)??fallback;
   return [...String(s??'').normalize('NFC')].reduce((t,c)=>t+(font.get(char(c))?.[1]??def[1])*z/1000,0);
  };
  const lines=(s,z,available,header=false)=>{
   const out=[];
   for(const row of String(s??'').split(/\r?\n/)){
    let chunk='';
    for(const w of row.trim().split(/\s+/)){
     const attempt=chunk?chunk+' '+w:w;
     if(width(attempt,z,header)<=available){chunk=attempt;continue;}
     if(chunk)out.push(chunk);
     chunk='';
     if(width(w,z,header)<=available){chunk=w;continue;}
     for(const c of w){if(chunk&&width(chunk+c,z,header)>available){out.push(chunk);chunk=c;}else chunk+=c;}
    }
    if(chunk||!row)out.push(chunk);
   }
   return out;
  };
 const navy='.083 .135 .224',quiet='.31 .37 .49',accent='.078 .255 .65',edge='.80 .85 .93',wash='.934 .95 .99';
  let cur=null,pages=[],y=0,group=null;
  function add(str){cur.ops.push(str);}
  const text=(x,t,s,z=10.5,c=navy,bold=false,header=false)=>{
   const actualHeader=header&&supportsHeading(s), strokes=bold&&!actualHeader;
   if(s)add('q '+c+' rg '+c+' RG '+(strokes?'.25 w ':'')+'BT /'+(actualHeader?'F2':'F1')+' '+z+' Tf '+(strokes?'2 ':'0 ')+'Tr 1 0 0 1 '+num(x)+' '+num(H-t)+' Tm <'+textCode(s,actualHeader)+'> Tj ET Q');
  };
  const rect=(x,t,w,h,c)=>add('q '+c+' rg '+num(x)+' '+num(H-t-h)+' '+num(w)+' '+num(h)+' re f Q');
  const ruleLine=(x,t,x1)=>add('q '+edge+' RG .56 w '+num(x)+' '+num(H-t)+' m '+num(x1)+' '+num(H-t)+' l S Q');
  const right=(x,t,s,z=10.4,c=navy,b=false)=>text(x-width(s,z),t,s,z,c,b);
  const fill=(x,t,p,c)=>add('q '+c+' rg '+p.map(([a,b],i)=>num(x+a)+' '+num(H-t-b)+(i?' l':' m')).join(' ')+' h f Q');
  const peg=/^PEG(?:\s|$)/.test(model.method),reverse=/^역산 DCF(?:\s|$)/.test(model.method),notPrice=peg||reverse;
  const modes={
   summary:['01  요약',''],
   assumptions:['02  사업과 가정','사업 구조와 전망 가정'],
   forecast:['03  실적 전망','같은 시나리오의 실적 전망'],
   valuation:peg?['04  평가 비율','성장 대비 비율 계산']:reverse?['04  역산 성장률','장기 성장률 역산']:['04  주당가치','주당가치 계산'],
   sources:['부록  출처·작성 기준','공시와 통계, 계산 기준']
  };
  function page(id,continued=false){
   group=id;const [part,title]=modes[id];cur={ops:[],links:[],part};pages.push(cur);
   fill(L,36,[[0,0],[15,0],[12,4],[5,4],[5,7],[10,7],[8,10],[5,10],[5,14],[0,14]],accent);
   text(L+21,48,'Finote  /  기업 리서치',11,navy,true);right(R,48,part,9.2,accent,true);ruleLine(L,61,R);
   y=95;
   if(continued){
    for(const s of lines(model.company+'  /  '+title+' · 계속',16,WIDTH,true)){text(L,y,s,16,navy,true,true);y+=21;}
    y+=12;
   }else if(title){text(L,y,title,23,navy,true,true);y+=30;}
  }
  function ensure(space){if(y+space>775)page(group,true);}
  function row(r,{bullet=false,color=navy,size=10.6,after=5}={}){
   const raw=typeof r==='string'?r:r?.text, url=safeURL(r?.url);
   if(!raw)return;
   for(const [i,s] of lines(raw,size,WIDTH-(bullet?16:0)).entries()){
    ensure(16);const x=L+(bullet?12:0);
    if(i===0&&bullet)rect(L+1,y-5,3,3,accent);
    text(x,y,s,size,url?accent:color);
    if(url&&s)cur.links.push({rect:[x,H-y-2,x+Math.min(R-x,width(s,size)),H-y+11],url});
    y+=15;
   }
   y+=after;
  }
  function section(title,rows,opts={}){
   if(!Array.isArray(rows)||!rows.length)return;
   ensure(49);text(L,y,title,13,navy,true);ruleLine(L,y+8,R);y+=26;
   for(const r of rows)row(r,opts);
   y+=11;
  }
  function table(title,table){
   if(!Array.isArray(table?.lines)||!table.lines.length)return;
   const z=9.5,col=[L+206,L+355,R-5];
   const tableHeads=(label)=>{
    ensure(57);text(L,y,label,13,navy,true);ruleLine(L,y+8,R);y+=26;
    text(L,y,'항목',z,quiet,true);
    for(const [i,v] of [table.from??'공시 기준',table.to??'시나리오'].entries())
     for(const [j,s] of lines(v,z,141).entries())right(col[i+1],y+(j*12),s,z,i?accent:quiet,true);
    const headHeight=12*Math.max(1,lines(table.from??'공시 기준',z,141).length,lines(table.to??'시나리오',z,141).length);
    y+=headHeight;ruleLine(L,y-3,R);y+=10;
   };
   tableHeads(title);
   for(const e of table.lines){
    if(!Array.isArray(e))continue;
    const cells=e.slice(0,3).map((v,i)=>lines(String(v??'—'),z,i?140:200));
    const total=14*Math.max(1,...cells.map(c=>c.length))+9;
    if(y+total>775){page(group,true);tableHeads(title+' · 계속');}
    for(const [i,c] of cells.entries())for(const [j,s] of c.entries()){
     if(!i)text(L,y+j*14,s,z);else right(col[i],y+j*14,s,z,i===2?accent:quiet,i===2);
    }
    y+=total;ruleLine(L,y-10,R);
   }
   y+=7;
  }
  function charts(data){
   const cost=data?.cost,margins=data?.margins;
   const costOK=Array.isArray(cost?.parts)&&cost.parts.length===3&&cost.parts.every(n=>Number.isFinite(n)&&n>=0)&&Math.abs(cost.parts.reduce((a,b)=>a+b,0)-100)<.03;
   const marginOK=Array.isArray(margins?.points)&&margins.points.length>=3&&margins.points.length<=5&&margins.points.every(p=>Array.isArray(p)&&/^\d{4}$/.test(p[0])&&Number.isFinite(p[1]));
   if(!costOK&&!marginOK)return;
   ensure(158);const t=y,w=costOK&&marginOK?WIDTH/2-11:WIDTH-8,f=n=>n.toLocaleString('ko-KR',{maximumFractionDigits:1});
   if(costOK){
    text(L,t,'매출 100원 중',12,navy,true);const colors=[accent,'.46 .61 .90','.81 .87 .98'];
    let x=L;
    for(const [i,v] of cost.parts.entries()){rect(x,t+17,w*v/100,23,colors[i]);if(w*v/100>31)text(x+7,t+33,f(v)+'원',8.7,i===0?'1 1 1':navy,true);x+=w*v/100;}
    for(const [i,title] of ['매출원가','판관비','영업이익'].entries()){
     const yy=t+61+i*15;rect(L,yy-6,6,6,colors[i]);text(L+11,yy,title,8.8,quiet);right(L+w,yy,f(cost.parts[i])+'원',8.8,navy,true);
    }
    const label=lines(cost.period??'동기간 연결 공시',8,w);
    for(const [j,s] of label.entries())text(L,t+115+j*11,s,8,quiet);
   }
   if(marginOK){
    const left=costOK?L+WIDTH/2+11:L,width0=costOK?WIDTH/2-11:WIDTH-8, vs=margins.points.map(p=>p[1]);
    const low=Math.min(0,...vs),high=Math.max(0,...vs),span=Math.max(1,high-low),chart=61,y0=t+25+chart*high/span,cell=width0/vs.length;
    text(left,t,'연간 영업이익률 추이',12,navy,true);ruleLine(left,y0,left+width0);
    for(const [i,v] of vs.entries()){
     const part=chart*Math.abs(v)/span,bx=left+i*cell+6,by=v>=0?y0-part:y0;
     rect(bx,by,cell-12,part,i===vs.length-1?accent:'.73 .81 .96');
     text(bx,Math.max(t+16,v>=0?by-4:by+part+10),f(v)+'%',8,navy,i===vs.length-1);
     text(bx,t+104,String(margins.points[i][0]),8.5,quiet);
    }
    const label=lines(margins.label??'',8,width0);
    for(const [i,s] of label.entries())text(left,t+115+i*11,s,8,quiet);
   }
   y=t+145;
  }
  const all=model.sections;
  const rowsOf=name=>all.filter(s=>s?.title===name).flatMap(s=>Array.isArray(s.rows)?s.rows:[]);
  const base=rowsOf('기업·작성 기준'),body=[...(base[0]===model.date?base.slice(1):base),...rowsOf('핵심 전망'),...rowsOf('공시 실적'),...rowsOf('같은 전망의 순이익과 순자산')];
  const inputs=[...rowsOf('대입한 자료와 가정'),...rowsOf('매출과 비용 가정')],formulas=rowsOf('계산식'),steps=[...rowsOf('계산 과정'),...rowsOf('평가에 쓸 수 있는 한 주의 이익')],warnings=[...rowsOf('해석과 적용 조건'),...rowsOf('다음에 확인할 사항')],sources=[...rowsOf('공시·통계·평가 방법 출처'),...rowsOf('출처와 작성 원칙')];
  const summary=model.pdfSummary,mult=model.pdfMultiple,hasMultiple=typeof mult?.value==='string';
  page('summary');
  for(const s of lines(model.company,32,WIDTH,true)){text(L,y,s,32,navy,true,true);y+=39;}
  row(model.method,{color:quiet,size:11,after:2});row(model.date,{color:quiet,size:9.5,after:17});
  const pad=16, split=L+344, available=hasMultiple?318:WIDTH-pad*2;
  const hi=lines(model.headline,23,available), v=hasMultiple?lines(mult.value,17,R-split-14):[], notes=hasMultiple?lines(mult.basis??'',8.4,R-split-14):[];
  const h=Math.max(61+hi.length*25,hasMultiple?51+v.length*20+notes.length*11:0);
  ensure(h+20);
  rect(L,y,WIDTH,h,wash);text(L+pad,y+21,/기업 전망/.test(model.method)?'저장한 전망의 주요 수치':peg?'이익 성장 대비 평가 비율':reverse?'입력한 가치에 필요한 연 성장률':'선택한 평가법의 한 주 참고값',9.7,accent,true);
  for(const [i,s] of hi.entries())text(L+pad,y+49+i*25,s,23,accent,true);
  if(hasMultiple){text(split,y+21,'실제로 적용한 배수',9.1,quiet,true);
   for(const [i,s] of v.entries())text(split,y+44+i*20,s,17,navy,true);
   for(const [i,s] of notes.entries())text(split,y+47+v.length*20+i*11,s,8.4,quiet);}
  y+=h+19;row(notPrice?'결과는 '+(peg?'배수와 이익 성장을 비교한 비율':'입력한 가치를 설명하는 연 성장률')+'입니다. 주당가치를 새로 계산하지 않았습니다.':'선택한 가정의 계산 결과입니다. 현재 주가나 투자 권유가 아닙니다.',{color:quiet,size:9.3,after:17});
  table('실적과 전망',summary);
  section('평가에 쓴 식',formulas);
  if(inputs.length||model.pdfCharts){page('assumptions');charts(model.pdfCharts);section('대입한 자료와 가정',inputs,{bullet:true});}
  if(body.length||summary?.lines?.length){
   page('forecast');table('기준 실적과 선택한 전망',summary);section('전망 수치의 근거',body,{bullet:true});
  }
  if(formulas.length||steps.length||warnings.length){page('valuation');section('계산식',formulas);section('숫자를 대입한 순서',steps,{bullet:true});section('해석과 적용 조건',warnings,{bullet:true});}
  const recognized=new Set(['기업·작성 기준','대입한 자료와 가정','계산식','계산 과정','해석과 적용 조건','공시·통계·평가 방법 출처','핵심 전망','공시 실적','같은 전망의 순이익과 순자산','매출과 비용 가정','평가에 쓸 수 있는 한 주의 이익','다음에 확인할 사항','출처와 작성 원칙']);
  page('sources');section('출처 원문',sources,{bullet:true});section('기업과 작성 기준',[model.date],{color:quiet});
  for(const s of all.filter(s=>s?.title&&!recognized.has(s.title)))section(s.title,s.rows,{bullet:true});
  const total=pages.length;
  for(const [i,p] of pages.entries()){
   cur=p;ruleLine(L,800,R);text(L,819,'Finote  /  기업 리서치',8,quiet,true);
   right(R-41,819,'가정 기반 계산 · 투자 권유 아님',8,quiet);
   right(R,819,String(i+1).padStart(2,'0')+' / '+String(total).padStart(2,'0'),8,navy,true);
  }

  const root=writer0.reserve(),tree=writer0.reserve();
  function addFont(name,source,charUse,serif=false){
  const fontStream=writer0.stream(source.font,source.flate?'/Filter /FlateDecode /Length1 '+source.fontLength:'/Length1 '+source.font.length);
  const sorted=[...charUse.entries()].sort((a,b)=>a[0]-b[0]),max=sorted.at(-1)?.[0]??0;
  const gidMap=new Uint8Array((max+1)*2),gid=new DataView(gidMap.buffer);
  const array=[];
  for(const [u,[g,advance]] of sorted){gid.setUint16(u*2,g);array.push(u+' ['+advance+']');}
  const gidStream=writer0.stream(gidMap);
  let cm='/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /'+name+'Unicode def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n';
  for(let i=0;i<sorted.length;i+=95){
   const chunk=sorted.slice(i,i+95);
   cm+=chunk.length+' beginbfchar\n'+chunk.map(([c])=>'<'+h2(c)+'> <'+h2(c)+'>').join('\n')+'\nendbfchar\n';
  }
  cm+='endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend';
  const cmRef=writer0.stream(enc(cm));
  const descriptor=writer0.add('<< /Type /FontDescriptor /FontName /'+name+' /Flags '+(serif?6:4)+' /FontBBox [-1100 -1100 3100 2920] /ItalicAngle 0 /Ascent 1160 /Descent -288 /CapHeight 720 /StemV '+(serif?119:80)+' /FontFile2 '+fontStream+' 0 R >>');
  const cid=writer0.add('<< /Type /Font /Subtype /CIDFontType2 /BaseFont /'+name+' /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor '+descriptor+' 0 R /DW 1000 /W ['+array.join(' ')+'] /CIDToGIDMap '+gidStream+' 0 R >>');
  return writer0.add('<< /Type /Font /Subtype /Type0 /BaseFont /'+name+' /Encoding /Identity-H /DescendantFonts ['+cid+' 0 R] /ToUnicode '+cmRef+' 0 R >>');
  }
  const font=addFont('FinoteNotesRegular',assets,used);
  const heading=headerMap?addFont('FinoteNotesHeadline',assets.heading,headUsed,true):null;
  const refs=pages.map(p=>{
   const ops=writer0.stream(enc(p.ops.join('\n')));
   const links=p.links.map(a=>writer0.add('<< /Type /Annot /Subtype /Link /Rect ['+a.rect.map(num).join(' ')+'] /Border [0 0 0] /A << /S /URI /URI '+sPDF(a.url)+' >> >>'));
   return writer0.add('<< /Type /Page /Parent '+tree+' 0 R /MediaBox [0 0 '+W+' '+H+'] /Resources << /Font << /F1 '+font+' 0 R '+(heading?'/F2 '+heading+' 0 R ':'')+'>> >> /Contents '+ops+' 0 R '+(links.length?'/Annots ['+links.map(x=>x+' 0 R').join(' ')+'] ':'')+'>>');
  });
  writer0.set(root,'<< /Type /Catalog /Pages '+tree+' 0 R /Lang (ko-KR) >>');writer0.set(tree,'<< /Type /Pages /Kids ['+refs.map(p=>p+' 0 R').join(' ')+'] /Count '+refs.length+' >>');
  return writer0.done(root);
 }
 const place=typeof document!=='undefined'?new URL('./report-assets/',document.currentScript?.src??document.baseURI):null;
 let loading=null;
 const getAsset=async name=>{const r=await fetch(new URL(name,place));if(!r.ok)throw new Error('PDF assets not available');return new Uint8Array(await r.arrayBuffer());};
 const loadFace=name=>Promise.all([getAsset(name+'.zfont'),getAsset(name+'-metrics.bin'),getAsset(name+'-size.txt')])
  .then(([font,metrics,n])=>({font,metrics,fontLength:Number(new TextDecoder().decode(n)),flate:true}));
 function preload(){if(!loading)loading=Promise.all([loadFace('finote-notes'),loadFace('finote-headline').catch(()=>null)])
  .then(([base,heading])=>({...base,heading})).catch(e=>{loading=null;throw e;});return loading;}
 function mount(panel,model){
  if(!place||!panel||!model)return;
  const J=FinoteValuationJourney,button=J.button('PDF 내려받기','btn soft finote-pdf'),status=J.E('span',null,'valuation-caption finote-pdf-status');
  const tools=J.E('div',null,'pdf-controls');status.setAttribute('role','status');tools.append(button,status);panel.prepend(tools);
  button.onclick=async()=>{
   const old=tools.querySelector('a[download]');if(old){old.click();return;}
   button.disabled=true;status.textContent='PDF를 만들고 있어요.';
   try{
    const pdf=make(model,await preload()),url=URL.createObjectURL(new Blob([pdf],{type:'application/pdf'}));
    const a=J.E('a','PDF 파일 열기 / 저장','link');a.href=url;a.download=(String(model.company).replace(/[\0-\x1f<>:"/\\|?*]+/g,'-').slice(0,40)||'Finote')+'-리서치.pdf';
    tools.append(a);status.textContent='다운로드가 시작되지 않으면 파일 링크를 눌러 주세요.';a.click();
    addEventListener('pagehide',()=>URL.revokeObjectURL(url),{once:true});
   }catch{status.textContent='PDF를 만들지 못했어요. 다시 눌러 주세요.';}
   button.disabled=false;
  };
 }
 return {make,mount};
})();
if(typeof module!=='undefined')module.exports=FinoteReportPdf;

