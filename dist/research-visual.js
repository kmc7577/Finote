'use strict';
// The report is rendered locally as SVG, never sent to a graphics service.
const FinoteResearchVisual=(()=>{
 const NS='http://www.w3.org/2000/svg', W=326, X=18, BODY=290, MAX=555;
 const make=(name,attrs={},text)=>{const node=document.createElementNS(NS,name);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));if(text!=null)node.textContent=String(text);return node;};
 const dom=(tag,text,cls)=>{const node=document.createElement(tag);if(text!=null)node.textContent=String(text);if(cls)node.className=cls;return node;};
 const plain=s=>String(s??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim();
 const link=s=>{try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}};
 const width=(s,sz)=>Array.from(s).reduce((n,c)=>n+(c.codePointAt(0)>255?1.04:/[WGMQ@%]/.test(c)?.81:/\s/.test(c)?.32:.62)*sz,0);
 function wrap(s,size,max=BODY){
  let cur='',lastBreak=-1;const lines=[];
  for(const char of Array.from(plain(s))){
   if(width(cur+char,size)>max&&cur){
    if(lastBreak>cur.length*.37){lines.push(cur.slice(0,lastBreak).trim());cur=cur.slice(lastBreak).trimStart();}
    else{lines.push(cur.trim());cur='';}
    lastBreak=-1;
   }
   cur+=char;
   if(/[ /·\-]/.test(char))lastBreak=cur.length;
  }
  if(cur.trim())lines.push(cur.trim());
  return lines;
 }
 function plan(model){
  const pages=[];let page={y:130,items:[]};pages.push(page);
  const items=Array.isArray(model?.sections)?model.sections:[];
  const put=(type,label,href=null)=>{
   const size=type==='section'?15:type==='summary'?24:type==='source'?11.8:13.5;
   const lh=type==='summary'?31:type==='section'?24:19;
   const lines=wrap(label,size, type==='summary'?BODY-18:BODY);
   if(!lines.length)return;
   if(type==='section'&&page.y+lh*2>MAX){page={y:107,items:[]};pages.push(page);}
   for(const row of lines){
    if(page.y+lh>MAX){page={y:107,items:[]};pages.push(page);}
    page.items.push({type,text:row,href,size,y:page.y});
    page.y+=lh;
   }
  };
  if(model?.headline){put('summary',model.headline);page.y+=8;}
  for(const section of items){
   if(!section||!Array.isArray(section.rows))continue;
   if(page.items.length)page.y+=6;
   put('section',section.title);
   for(const item of section.rows){
    const o=typeof item==='string'?{text:item}:item;
    if(o?.text)put(o.url?'source':'row',o.text,link(o.url));
    if(o?.url&&link(o.url)&&plain(o.text)!==plain(o.url))put('source',o.url,link(o.url));
   }
  }
  return pages;
 }
 const font='system-ui, -apple-system, "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
 const text=(s,x,y,size,fill='#24364e',weight=400)=>make('text',{x,y,'font-size':size,fill,'font-weight':weight,'font-family':font},s);
 const rows=sections=>sections.flatMap(s=>[s.title,...s.rows.map(row=>typeof row==='string'?row:row.text+(row.url?' '+row.url:''))]);
 function draw(page,model,i,total){
  const height=Math.max(245,page.y+48),svg=make('svg',{xmlns:NS,viewBox:'0 0 '+W+' '+height,role:'img',
   'aria-label':'Finote 리서치 리포트 '+model.company+', '+(i+1)+' / '+total+'쪽','class':'report-svg'});
  svg.append(make('title',{},plain(model.company)+' 리서치 리포트 · '+(i+1)+'쪽'),make('desc',{},page.items.map(e=>e.text).join('\n')),
   make('rect',{x:0,y:0,width:W,height,rx:11,fill:'#ffffff',stroke:'#d3deed'}),
   make('rect',{x:0,y:0,width:W,height:7,rx:2,fill:'#173965'}));
  const repeated=wrap(model.company,21,BODY).slice(0,2),titleY=57;
  svg.append(text('FINOTE  /  RESEARCH NOTE',X,32,11,'#2b5685',760));
  repeated.forEach((s,n)=>svg.append(text(s,X,titleY+24*n,21,'#142b49',760)));
  const yTitle=repeated.length>1?102:81;
  const stamp=wrap((model.date||'기준일 별도 표시')+'  ·  '+(model.method||'기업 전망'),10.2,BODY)[0]||'';
  svg.append(text(stamp,X,yTitle,10.2,'#4c6280',520),make('line',{x1:X,y1:yTitle+8,x2:W-X,y2:yTitle+8,stroke:'#b8cae0','stroke-width':1}));
  const shift=repeated.length>1?20:0;
  for(const x of page.items){
   const y=x.y+shift,yx=x.type==='summary'?X+8:X;
   if(x.type==='summary')svg.append(make('rect',{x:X,y:y-x.size-1,width:BODY,height:x.size+12,rx:5,fill:'#e9f1ff'}));
   if(x.type==='section')svg.append(make('rect',{x:X-7,y:y-11,width:3,height:12,rx:1,fill:'#376cbd'}));
   const label=text(x.text,yx,y,x.size,x.type==='source'?'#285888':x.type==='section'||x.type==='summary'?'#173c75':'#253750',x.type==='row'||x.type==='source'?430:720);
   if(x.href){
    const a=make('a',{href:x.href,target:'_blank',rel:'noopener noreferrer',tabindex:0});
    label.setAttribute('text-decoration','underline');a.append(label);svg.append(a);
   }else svg.append(label);
  }
  svg.append(make('line',{x1:X,y1:height-25,x2:W-X,y2:height-25,stroke:'#dce6f2'}),
    text('가정에 따른 분석 · 현재 주가나 매매 권유가 아니에요',X,height-10,8.5,'#546781',450),
    text(''+(i+1)+' / '+total,W-48,height-10,9.5,'#29496f',680));
  return svg;
 }
 function normalize(input,{retainRowBreaks=false}={}){
  const rowText=t=>retainRowBreaks?String(t??'').split(/\r\n?|\n/).map(plain).filter(Boolean).join('\n'):plain(t);
  return {company:plain(input?.company||'기업'),date:plain(input?.date),method:plain(input?.method),headline:plain(input?.headline),
   sections:(Array.isArray(input?.sections)?input.sections:[]).map(s=>({title:plain(s?.title||'참고'),
    rows:(Array.isArray(s?.rows)?s.rows:[]).map(item=>{
     if(typeof item==='string')return link(item)&&item.startsWith('https:')?{text:'공시 또는 통계 원문',url:link(item)}:rowText(item);
     return {text:rowText(item?.text),url:link(item?.url)};
    }).filter(v=>typeof v==='string'?!!v:!!v.text)}))};
 }
 function render(host,input){
  const model=normalize(input),pages=plan(model);
  const container=dom('div',null,'research-visual');for(let i=0;i<pages.length;i++){
   const frame=dom('figure',null,'report-sheet');frame.append(draw(pages[i],model,i,pages.length));container.append(frame);
  }
  host.replaceChildren(container);
  const alt=dom('details',null,'q-proof report-readable');alt.append(dom('summary','텍스트와 출처로도 보기'));
  for(const section of model.sections){alt.append(dom('h3',section.title));for(const item of section.rows){
    if(typeof item==='string')alt.append(dom('p',item));else{
      const p=dom('p',item.text+(item.url?' · ':''));
      if(item.url){const a=dom('a','원문 열기');a.href=item.url;a.target='_blank';a.rel='noopener noreferrer';p.append(a);}
      alt.append(p);
    }
  }}
  host.append(alt);
  return pages.length;
 }
 return {plan,normalize,wrap,width,render};
})();
if(typeof module!=='undefined')module.exports=FinoteResearchVisual;
