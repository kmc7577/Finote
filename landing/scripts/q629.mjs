import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const copy=JSON.parse(readFileSync(new URL("../lib/q629-questions.json",import.meta.url),"utf8"));

// Only the new catalogue calls this step. Old files, answers and digests stay intact.
export function applyQ629Questions(input) {
  if (!Object.hasOwn(copy,input.code)) return input;
  const edits=copy[input.code];
  const pending=new Set(Object.keys(edits));
  const questions=input.questions.map(q=>{
    if (!q.active || !Object.hasOwn(edits,q.id)) return q;
    assert.ok(pending.delete(q.id),`중복된 활성 문항 ${q.id}`);
    const edit=edits[q.id];
    assert.ok(Object.keys(edit).length && Object.entries(edit).every(([key,text])=>
      ["question","lead"].includes(key) && typeof text==="string" && text.trim() && text!==q[key]
    ),`Q6.29 문구 확인 필요 ${q.id}`);
    return {...q,...edit};
  });
  assert.equal(pending.size,0,`활성 문항을 찾을 수 없어요. ${[...pending].join(", ")}`);
  return {...input,questions};
}
