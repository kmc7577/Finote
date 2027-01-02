// Verify all selectable method paths and diagnostic/blocked behavior at default and mixed answers.
const {load,app,catalog}=require('./workers.cjs')
const {valueBridge}=require(app+'/landing/lib/value-bridge.ts')
const path=require('node:path'),fs=require('node:fs')
const dir=path.resolve(process.argv[2])
const init=load(dir)
let errors=0,anomalies=[],count={기본:{available:0,held:0},혼합:{available:0,held:0}},cash={dcf:0,fcfe:0,rim:0,ddm:0}
let next=[]
function flag(code,m,tag,reason){errors++;if(errors<10)console.error(code,m,tag,reason)}
for(const code of Object.keys(catalog)){
 const {input,ids,run}=init(code)
 for(const [key,arr] of [['기본',ids.map(i=>2)],['혼합',ids.map((q,i)=>i%2?1:3)]]){
   const ans=Object.fromEntries(ids.map((q,i)=>[q,arr[i]]))
   const main=run(ans)
   for(const m of main.methods){
     const o=run(ans,'default',m.id),r=o.report,b=valueBridge(input,r)
     if(!m.usable){
        count[key].held++
        if(!o.blocked||b.available||r.valuation.value!==null||!b.notes.length)flag(code,m.id,key,['held',r.valuation])
     }else{
        count[key].available++
        if(o.blocked||!b.available||r.valuation.value!==m.value||b.result!==Math.round(m.value).toLocaleString('ko-KR')+'원')flag(code,m.id,key,['available',r.valuation])
        if(!b.rows.length)flag(code,m.id,key,['empty'])
        if(['fcfe','dcf','ddm','rim'].includes(m.id)){
          cash[m.id]++
          const x=r.valuation.inputs,disc=x.periods.map(t=>(1+x.r/100)**(t/12)),i=x.r/100,g=x.g/100
          let flows,tail,initial=0,adj=0,scale=1
          if(m.id==='rim'){
            let book=initial=x.bps
            flows=x.epsList.map((eps,j)=>{
              const change=eps-x.dpsList[j],excess=eps-book*(disc[j]-1)
              book+=change
              return excess
            })
            tail=flows.at(-1)
          }else if(m.id==='ddm'){
            flows=x.dividends;tail=x.termBase??flows.at(-1)
          }else{
            flows=x.flows;tail=x.steady==null?flows.at(-1):x.steady*(1-g/i)
            scale=1e8/x.shares
            if(m.id==='dcf')adj=x.cash-x.debt-x.preferred-x.nci
          }
          let pv=tail*(1+g)/(i-g)
          for(let j=flows.length-1;j>=0;j--)pv=(pv+flows[j])/disc[j]
          const value=(initial+pv+adj)*scale
          if(!(Math.abs(value-m.value)<1e-6))flag(code,m.id,key,['PV',value,m.value])
        }
        if(key==='혼합'&&o.base.valuation.value===null)anomalies.push([code,m.id,'no base',o.base.valuation.state])
        if(key==='혼합'&&o.effects.some(f=>f.value==null))anomalies.push([code,m.id,'held effect',o.effects.filter(f=>f.value==null).map(f=>f.id)])
     }
     for(const f of ['salesWon','opWon','pretaxWon','netWon','parentWon','eps','bps']){
       if(r[f]!==main.report[f])flag(code,m.id,key,['profit changed on switch',f])
     }
   }
 }
}
console.log(JSON.stringify({errors,count,cash,anomalies}))
if(errors)process.exitCode=1
