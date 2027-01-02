const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict')
const app=path.resolve(__dirname,'../..')
const catalog=require(app+'/landing/lib/active-catalog.json')
const baseline=process.argv[3] && path.resolve(process.argv[3])
function load(dir,previous=false){
   const index=previous?require('../../landing/lib/q626-catalog.json'):catalog
   const read=name=>fs.readFileSync(path.join(dir,name),'utf8')
   const src=new vm.Script(read('projection-core.js'))
   return function init(code){
      const input=JSON.parse(read('studies/'+code+'-'+index[code].digest+'.json'))
      assert.equal(input.code,code);assert.equal(input.inputDigest,index[code].digest)
      const ids=input.questions.filter(q=>q.active).map(q=>q.id)
      assert.equal(ids.length,index[code].questions);assert.equal(new Set(ids).size,ids.length)
      let first=true,answer
      const ctx=vm.createContext({console,structuredClone,URL,self:{postMessage(o){answer=o}},importScripts(f){
         assert.equal(f,'../projection-core.js');src.runInContext(ctx)
      }})
      vm.runInContext(read('company/'+code+'.js'),ctx)
      function run(answers={},choice='default',method=undefined,explain=false){
         answer=undefined
         ctx.self.onmessage({data:{input:first?input:undefined,answers,choice,method,explain}})
         first=false
         assert.ok(answer&&!answer.error,code+' '+answer?.error)
         return answer
      }
      return {input,ids,run}
   }
}
module.exports={load,app,catalog,baseline}
