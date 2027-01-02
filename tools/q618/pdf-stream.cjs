// Run after building the local beta engine. Only synthetic answers. Never contacts a server.
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),assert=require("node:assert/strict");
const {researchPdf}=require("../../landing/lib/research-pdf.ts");
const {lessons}=require("../../landing/lib/method-lessons.ts");
const engine=process.env.NARU_Q532_ENGINE || 'landing/public/engine';
const catalog=require("../../landing/lib/active-catalog.json");
const read=(...ns)=>fs.readFileSync(path.join(engine,...ns),'utf8');
const shared=new vm.Script(read("projection-core.js"));
const {body}=JSON.parse(read("report-fonts.json"));
const fonts={body:{font:Buffer.from(body.font,'base64'),metrics:Buffer.from(body.metrics,'base64'),length:body.length}};
const sample=['271560','005930','323410','035420','003490','471820'];
// Optional second pass. Pre-revision directions come from the independent
// ranked audit, not from the new inline notes that this test is checking.
const directions=process.env.NARU_Q626_DIRECTIONS ? JSON.parse(fs.readFileSync(process.env.NARU_Q626_DIRECTIONS,"utf8")) : null;
const revised={...require("../../landing/lib/q621-rates.json"),...require("../q628/patch.json")};
const codes=[...new Set([...sample,...Object.keys(catalog)])];
for(const code of codes){
  const {digest,questions}=catalog[code];
  const input=JSON.parse(read('studies',code+'-'+digest+'.json'));
  assert.equal(input.inputDigest,digest);
  const qs=input.questions.filter(q=>q.active);
  assert.equal(qs.length,questions);
  let result;
  const cx=vm.createContext({console,URL,structuredClone,self:{postMessage:r=>{result=r}},
    importScripts(f){assert.equal(f,'../projection-core.js');shared.runInContext(cx)}});
  vm.runInContext(read('company',code+'.js'),cx);
  function run(data){
    result=null;cx.self.onmessage({data});
    assert.ok(result && !result.error,result?.error);
    return result;
  }
  run({input});
  function render(tag,indexes,choice,method){
    const answers=Object.fromEntries(qs.map((q,i)=>[q.id,indexes[i%indexes.length]]));
    const output=run({answers,choice,method,explain:true});
    const sensitivity=run({answers,choice,method,sensitivity:true}).sensitivity;
    const {report:r,base}=output;
    assert.equal(sensitivity.length,qs.length);
    const close=(a,b,eps=.001)=>assert.ok(Math.abs(a-b)<eps,[tag,a,b].join(' '));
    if(r.businesses?.length){
      close(base.salesWon+r.businesses.reduce((a,g)=>a+g.delta,0),r.salesWon,10);
      for(const g of r.businesses)if(g.segments)close(g.segments.reduce((a,s)=>a+s.base*s.quantity*s.unit,0),g.amount+g.delta,10);
    }
    const c=r.comparison;
    if(c){
      close(c.own*.4+c.peers.reduce((a,p)=>a+p.weight*p.multiple,0),c.value);
      close(c.previous+c.change,r.valuation.value);
      if (r.method==="pbr" || r.method==="per") close((r.method==="pbr"?r.bps:r.eps)*c.value,r.valuation.value,.01);
    }
    // Exercise every lesson even when the worker has no applicable company.
    // Deliberately withhold the value so teaching examples cannot leak into the headline.
    if(tag==="271560"){
      assert.equal(Object.keys(lessons).length,16);
      for(const [id,lesson] of Object.entries(lessons)){
        const blocked="실습용 자료 부족";
        const report={...r,method:id,comparison:undefined,valuation:{value:null,reason:blocked,steps:[],warnings:[],inputs:{}}};
        const fixture={...output,blocked,report};
        const sample=researchPdf({input,output:fixture,answers,sensitivity:[],fonts,date:"TEST"});
        assert.deepEqual(sample.missing,[],id);
        const record={tag:"lesson-"+id,code,method:id,pages:sample.pages,value:null,topic:lesson.topic,
          questions:[lesson.story,lesson.link,lesson.note,lesson.axis,...lesson.cases.map(c=>c.label+" →")],answerCount:qs.length};
        stream(sample.bytes, record);
      }
    }
    const pdf=researchPdf({input,output,answers,sensitivity,fonts,date:new Date().toISOString().slice(0,10).replaceAll('-','.')});
    assert.deepEqual(pdf.missing,[],tag);
    const record={tag,code,method:r.method,pages:pdf.pages,value:output.blocked?null:r.valuation.value,
      topic:lessons[r.method]?.topic,source:!!c,op:r.opWon,base:base.salesWon,
      sales:r.salesWon,questions:qs.map(q=>q.question),answerCount:qs.filter(q=>answers[q.id]<5).length};
    if(directions){
      const target=qs.filter(q=>Object.hasOwn(directions,q.id));
      record.notices=target.filter(q=>!revised[q.id]).length;
      record.updates=target.filter(q=>revised[q.id]).map(q=>revised[q.id].calibration.review520.down.source);
    }
    stream(pdf.bytes, record);
  }
  if(directions){
    if(qs.some(q=>Object.hasOwn(directions,q.id)))
      render("direction-"+code,qs.map(q=>directions[q.id]??2),input.peerProfile?.peers[0]??'skip');
    continue;
  }
  render(code,[3,1],input.peerProfile?.peers[0]??'skip');
  if(code==='271560'){
    render('orion',[3],'skip');
    render('only',[3,2],'skip');
    render('same',[2],'skip');
    render('skip',[5,6],input.peerProfile.peers[0]);
  }
  if(code==='005930'){
    render('samsung',[3],'skip');
    render('dcf',[3],'skip','dcf');
    render('down',[0],'skip');
  }
  if(code==='323410')render('bank',[5,6],'default');
  {
    if(code==='005930'){
      render('memory',[3,2,3,4,5,6],input.peerProfile.peers[0]);
      render('memory-dcf',[3,2,3,4,5,6],input.peerProfile.peers[0],'dcf');
    }
    if(code==='271560')render('snack',[3,1],'skip');
    if(code==='003490')render('air',[3,4,1,5],input.peerProfile.peers[0]);
    if(['006910','031980','050960'].includes(code)){
      // Unlike a skipped peer step, a direct DCF journey has never asked the user to compare.
      const choice=input.peerProfile?.methods[input.recommended]?'skip':'default';
      render('debt-'+code,[2],choice,'dcf');
    }
  }
}
function stream(bytes, record){
  const send=b=>{while(b.length)b=b.subarray(fs.writeSync(1,b))};
  send(Buffer.from(JSON.stringify({...record,length:bytes.length})+'\n'));send(bytes);
}
