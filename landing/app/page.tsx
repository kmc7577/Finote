import AnswerDemo from "@/components/AnswerDemo";
import Mark from "@/components/Mark";
import { links } from "@/lib/links";
import { PICKS } from "@/lib/picks";
import { companyName, firstQuestions } from "@/lib/questions.server";

export default function Home() {
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-paper focus:px-4 focus:py-2"
      >
        본문으로 건너뛰기
      </a>
      <Header />
      <main id="main">
        <Hero />
        <RealQuestions />
        <ReportParts />
        <Principles />
      </main>
      <Closing />
    </>
  );
}

const wrap = "mx-auto max-w-6xl px-5 sm:px-8";
const h2 = "font-thought text-[1.75rem] leading-snug tracking-[-0.04em] text-ink sm:text-[2.25rem]";

function Header() {
  return (
    <header className={`${wrap} flex h-16 items-center justify-between`}>
      <span className="flex items-center gap-2 text-[1.35rem] font-bold tracking-[-0.04em] text-ink">
        <Mark bare className="h-[0.8em] w-[0.85em]" />
        나루
      </span>
      <a
        href={links.analyze}
        className="inline-flex min-h-11 items-center rounded-full px-3 font-semibold text-blue hover:bg-blue-tint"
      >
        회사 고르기
      </a>
    </header>
  );
}

function Hero() {
  return (
    <section aria-labelledby="hero-title">
      <div className={`${wrap} grid gap-6 pb-9 pt-6 sm:pt-8 lg:grid-cols-[1.5fr_1fr] lg:items-end lg:gap-12 lg:pb-10`}>
        <h1
          id="hero-title"
          className="font-thought text-[clamp(2.6rem,9.5vw,5.75rem)] leading-[1.12] tracking-[-0.06em] text-ink"
        >
          “잘될 것
          <br />
          같은데?”
        </h1>
        <div className="lg:pb-3">
          <p className="max-w-md text-lg leading-relaxed text-ink-soft">
            그 생각이 맞다면 회사 실적과 한 주의 가치는 얼마나, 왜 달라질까요? 아는 만큼만 답하면 나루가 계산해서 보여
            줘요.
          </p>
          <a
            href={links.analyze}
            className="mt-6 inline-flex min-h-13 items-center rounded-full bg-blue px-7 text-lg font-semibold text-white hover:bg-[#1d4cc9]"
          >
            내가 아는 회사로 해 보기
          </a>
          <p className="mt-3 text-sm text-muted">가입 없이 바로 쓸 수 있어요.</p>
        </div>
      </div>
      <AnswerDemo />
    </section>
  );
}

function RealQuestions() {
  const questions = firstQuestions();
  return (
    <section aria-labelledby="questions-title" className="border-t border-line py-16 sm:py-24">
      <div className={`${wrap} grid gap-8 lg:grid-cols-[1fr_1.9fr] lg:gap-16`}>
        <div>
          <h2 id="questions-title" className={h2}>
            회사 하면 떠오르는
            <br />
            모습으로 물어요
          </h2>
          <p className="mt-4 max-w-sm leading-relaxed text-ink-soft">
            어려운 공시 용어는 묻지 않아요. 먹어 보고, 써 보고, 길에서 본 것만으로 답할 수 있어요. 하나를 골라 바로 시작해
            보세요.
          </p>
        </div>
        <ul>
          {PICKS.map((code) => (
            <li key={code} className="border-b border-line first:border-t">
              <a href={links.company("d" + code)} className="group block py-5">
                <span className="block font-thought text-xl leading-snug tracking-[-0.03em] text-ink group-hover:text-blue sm:text-2xl">
                  {questions[code].question}
                </span>
                <span className="mt-1.5 block text-[0.95rem] text-muted">{companyName(code)}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const PARTS = [
  { who: "내가 고른 방향", what: "조금 늘 것 같아요", why: "언제든 다시 고를 수 있어요. 고르면 결과도 다시 계산해요." },
  { who: "나루가 정한 폭", what: "+5%", why: "‘조금’을 5%로 옮긴 연습용 눈금이에요. 회사의 전망이 아니에요." },
  { who: "공시에서 가져온 숫자", what: "회사의 매출과 이익", why: "금융감독원 OpenDART 보고서예요. 기준 기간과 원문을 함께 보여 줘요." },
];

function ReportParts() {
  return (
    <section aria-labelledby="report-title" className="bg-wash py-16 sm:py-24">
      <div className={wrap}>
        <h2 id="report-title" className={h2}>
          끝나면 무엇이 내 생각이고
          <br />
          무엇이 사실인지 나뉘어 보여요
        </h2>
        <dl className="mt-10">
          {PARTS.map((p) => (
            <div key={p.who} className="grid gap-x-8 gap-y-1 border-t border-[#d3dbe9] py-5 md:grid-cols-[13rem_15rem_1fr] md:items-baseline">
              <dt className="text-ink-soft">{p.who}</dt>
              <dd className="text-xl font-bold tracking-[-0.03em] text-ink">{p.what}</dd>
              <dd className="leading-relaxed text-ink-soft">{p.why}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

const PRINCIPLES = [
  {
    title: "주가를 맞히려 하지 않아요",
    body: "한 주의 가치는 내 가정으로 계산한 값이에요. 사고팔 신호로 보여 주지 않아요.",
  },
  {
    title: "많이 팔리는 것과 비싸게 파는 것을 나눠 물어요",
    body: "사는 사람이 늘고 값은 내릴 수도 있어요. 두 생각을 하나로 뭉치지 않아요.",
  },
  {
    title: "같은 생각은 한 번만 계산해요",
    body: "이미 답한 내용을 다른 말로 다시 묻거나 두 번 더하지 않아요.",
  },
  {
    title: "모르면 모른다고 해도 돼요",
    body: "‘잘 모르겠어요’는 ‘비슷해요’로 바꿔 적지 않고, 답하지 않은 질문으로 남겨요.",
  },
];

function Principles() {
  return (
    <section aria-labelledby="principles-title" className="py-16 sm:py-24">
      <div className={wrap}>
        <h2 id="principles-title" className={h2}>
          나루가 지키는 약속
        </h2>
        <ul className="mt-10 grid gap-x-12 gap-y-9 sm:grid-cols-2">
          {PRINCIPLES.map((p) => (
            <li key={p.title}>
              <h3 className="text-lg font-bold tracking-[-0.02em] text-ink">{p.title}</h3>
              <p className="mt-1.5 max-w-md leading-relaxed text-ink-soft">{p.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Closing() {
  return (
    <footer className="bg-blue text-white">
      <div className={`${wrap} py-14 sm:py-20`}>
        <p className="font-thought text-[1.75rem] leading-snug tracking-[-0.04em] sm:text-[2.5rem]">
          요즘 잘될 것 같은 회사, 있나요?
        </p>
        <a
          href={links.analyze}
          className="mt-7 inline-flex min-h-13 items-center rounded-full bg-white px-7 text-lg font-semibold text-blue hover:bg-blue-tint focus-visible:outline-white"
        >
          그 회사로 시작하기
        </a>
        <p className="mt-14 max-w-2xl text-sm leading-relaxed text-white/90">
          나루는 투자 권유가 아니에요. 화면의 예상 실적과 한 주의 가치는 사용자의 답과 앱의 가정으로 계산한 값이에요. 실적
          자료는 금융감독원 OpenDART 정기보고서에서 가져왔어요.
        </p>
      </div>
    </footer>
  );
}
