// A fictional annual exercise. No imports, persisted state or live financial inputs.
"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const fmt = n => n.toLocaleString("ko-KR", {maximumFractionDigits: 3});
  const topics = [
    ["판매량", "올해 이 회사 과자가 더 많이 팔릴까요?",
      "작년에는 1,000만 봉지가 팔렸어요. 편의점에서 이 과자를 더 자주 볼지, 다른 과자에 자리를 내줄지 떠올려 보세요.",
      ["덜 팔려요", "비슷해요", "더 팔려요"], [900, 1000, 1100], "만 봉지"],
    ["한 봉지 가격", "과자 한 봉지를 팔 때 회사가 받는 돈이 늘까요?",
      "작년엔 한 봉지에 1,000원을 받았어요. 가격표가 그대로여도 회사가 할인 비용을 더 내면 받는 돈은 줄어요.",
      ["내려요", "비슷해요", "올라요"], [950, 1000, 1050], "원"]
  ];
  const answers = [null, null];
  let step = 0;
  function model(selected=answers) {
    const [q,p] = topics.map((row,i) => row[4][selected[i]] ?? row[4][1]);
    const sales = q * p / 10000; // ten thousand bags × won, in 100 million won
    const profit = sales / 10;
    const eps = profit * 100; // 1 million common shares
    return {q,p,sales,profit,eps,value:Math.round(eps * 15)};
  }
  function line(type, text, parent=$("explain")) {
    const el = document.createElement(type);
    el.textContent = text;
    parent.append(el);
  }
  function refresh() {
    const {q,p,sales,profit,eps,value} = model();
    const n = answers.filter(x => x !== null).length;
    const summary = step === 2;
    $("metric").textContent = summary ? "올해 예상 매출" : "지금 답으로 본 매출";
    $("amount").textContent = n ? fmt(sales) + "억 원" : "답을 골라 보세요";
    const y1 = 72 - (q-1000) * .20, y2 = 72 - (sales-100)*2;
    const trail = "M10 72" + (n ? " L320 "+y1 : "") + (n===2 ? " L630 "+y2 : "");
    $("trail").setAttribute("d",trail);
    $("track").setAttribute("d",trail + (n===2 ? "" : " L630 "+y2));
    $("boat").style.left = n === 0 ? "0" : n===1 ? "calc(50% - 16px)" : "calc(100% - 35px)";
    $("boat").style.top = (n===2 ? y2 : y1) / 112 * 100 + "%";
    $("explain").replaceChildren();
    $("next").hidden = !summary && answers[step] === null;
    $("next").textContent = ["다음 질문", "한 주의 가치 계산하기", "처음부터 다시 해보기"][step];
    if (!n) return;
    const held = answers.flatMap((x,i) => x >= 3 ? [topics[i][0] + (x===3 ? " ‘잘 모르겠어요’" : " ‘건너뛰기’")] : []);
    const formula = fmt(q)+"만 봉지 × "+fmt(p)+"원 = "+fmt(sales)+"억 원";
    if (!summary) {
      line("strong", formula);
      if (answers[step] >= 3) line("p","이 답은 작년과 같은 수치로 계산해요.");
      if (!step) line("p", answers[1] === null ? "한 봉지 가격은 아직 작년과 같아요." : "두 번째 답은 그대로 두고 계산했어요.");
      else line("p","작년처럼 매출의 10%가 이익으로 남는다면, 올해 순이익은 "+fmt(profit)+"억 원이에요.");
      return;
    }
    const diff = value - 15000;
    line("strong","예상 한 주 가치 "+fmt(value)+"원");
    line("p",diff ? "작년과 같은 조건으로 계산한 15,000원보다 "+fmt(Math.abs(diff))+"원 "+(diff>0?"높아요.":"낮아요.") : "작년과 같은 조건으로 계산한 15,000원과 같아요.");
    // The short result stays visible. Keep the three calculation steps together.
    const breakdown=document.createElement("details");
    const caption=document.createElement("summary");
    caption.textContent="매출에서 한 주 가치까지 계산 과정";
    breakdown.append(caption);
    line("p","① "+formula,breakdown);
    line("p","② 매출 100원마다 10원이 남는다고 가정해요. 순이익 "+fmt(profit)+"억 원을 100만 주로 나누면 한 주당 "+fmt(eps)+"원이에요.",breakdown);
    line("p","③ 한 주당 이익 "+fmt(eps)+"원 × 15배 = "+fmt(value)+"원이에요. 15배는 계산을 익히기 위해 정한 예시예요.",breakdown);
    line("p","한 주당 이익 "+fmt(eps)+"원에 연습용 배수 15배를 곱했어요.");
    $("explain").append(breakdown);
    if(q!==1000 || p!==1000) {
      // Reset one factor while holding the other choice, using the same model.
      const heldQ=model([1,answers[1]]).value, heldP=model([answers[0],1]).value;
      const compare=(item,v)=>item+"만 작년과 같다면 "+fmt(v)+"원으로, 지금보다 "+fmt(Math.abs(value-v))+"원 "+(value>v?"낮아요.":"높아요.");
      if(q!==1000) line("p",compare("판매량",heldQ));
      if(p!==1000) line("p",compare("한 봉지 가격",heldP));
    }
    if (q!==1000 && p!==1000) line("p","가격이 바뀌면 더 팔거나 덜 파는 봉지에도 새 가격이 적용돼요. 한 가지씩 되돌린 차이를 더하면 이 부분을 두 번 세게 돼요.");
    if (held.length) line("p",held.join(", ")+" 선택으로 작년 값을 유지했어요.");
    line("p","다음에는 매장에서 이 과자가 얼마나 자주 채워지는지, 할인 행사가 잦아졌는지 살펴보세요.");
    line("p","실제 주가를 예측하거나 매매를 권하지 않아요.");
  }
  function show(focus=true) {
    $("panel").dataset.stage=step===2?"result":"question";
    $("back").hidden = !step;
    $("back").textContent = step===2 ? "답 바꿔 보기" : "이전 질문";
    $("choices").replaceChildren();
    if (step===2) {
      $("step").textContent="내 답으로 본 올해";
      $("title").textContent="이익을 한 주씩 나눠 볼게요";
      $("hint").textContent="과자를 팔아 남긴 이익이 기준이에요. 한 주당 이익의 몇 배로 가치를 계산할지 정하는 방법을 PER이라고 해요.";
    } else {
      const [name,title,hint,labels,values,unit]=topics[step];
      $("step").textContent = "질문 "+(step+1)+" / 2 · "+name;
      $("title").textContent = title;
      $("hint").textContent = hint;
      [...labels,"잘 모르겠어요","건너뛰기"].forEach((label,i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = label;
        b.className = i < 3 ? "choice" : "soft";
        b.setAttribute("aria-pressed", String(answers[step] === i));
        if (i<3) {
          const span=document.createElement("span");
          span.textContent = fmt(values[i])+unit;
          b.append(span);
        }
        b.onclick=() => {
          answers[step]=i;
          for(const item of $("choices").children) item.setAttribute("aria-pressed",String(item===b));
          refresh();
          if ($("next").getBoundingClientRect().bottom > innerHeight) $("next").scrollIntoView({block:"nearest"});
        };
        $("choices").append(b);
      });
    }
    refresh();
    if(focus) {
      $("title").focus({preventScroll:true});
      window.scrollTo(0,0);
    }
  }
  $("back").onclick=()=>{if(step>0){step--;show();}};
  $("next").onclick=()=> {
    if(step===2){step=0;answers.fill(null);}
    else if (answers[step]!==null) step++;
    show();
  };
  window.addEventListener("pageshow", e=>{ if(e.persisted){answers.fill(null);step=0;show(false);} });
  show(false);
})();
