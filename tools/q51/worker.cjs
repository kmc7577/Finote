// Read the pinned worker sources. No browser storage, bundling or network access.
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { applyQ4 } = require('../../landing/scripts/q4.mjs');
const patches = require('../../landing/q4/01.json');

function original(code, profiles) {
  if (!['005930','271560'].includes(code)) throw Error('실험 범위 밖');
  const data = applyQ4(require('../../landing/q31/'+code+'.json'), patches.find(p => p.code === code));
  if (profiles) {
    const profile = profiles[code];
    if (!profile || profile.name !== data.name || profile.receipt !== data.receipt ||
        !profile.methods[data.recommended]) throw Error('비교기업 파일 불일치');
    data.peerProfile = structuredClone(profile);
    data.recommendationReason = profile.recommendationReason;
  }
  return data;
}

function worker() {
  let answer;
  const self = { postMessage(x) { answer = x; } };
  const context = vm.createContext({self, URL, console, structuredClone, location:{hash:''}});
  const landing = path.resolve(__dirname, '../../landing');
  const files = require('../../landing/q30/scripts.json').map(file =>
    file === 'q30/bootstrap.js' ? file : file.startsWith('q30/') ?
      'q30/runtime/'+file.slice(4) : '../dist/'+file);
  for (const file of [...files, '../dist/naru-peers.js', 'q30/worker.js']) {
    vm.runInContext(fs.readFileSync(path.join(landing,file),'utf8'),context,{filename:file});
  }
  return request => {
    answer = null;
    self.onmessage({data:structuredClone(request)});
    if (!answer || answer.error) throw Error(answer?.error || '응답 없음');
    return structuredClone(answer);
  };
}
module.exports = { original, worker };
