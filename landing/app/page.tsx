import AnswerDemo from "@/components/AnswerDemo";
import Mark from "@/components/Mark";
import { links } from "@/lib/links";
import { PICKS } from "@/lib/picks";
import { companyName, firstQuestions, demoRates } from "@/lib/questions.server";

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
        <Purpose />
        <RealQuestions />
        <ReportParts />
        <NameStory />
        <Principles />
      </main>
      <Closing />
    </>
  );
}

const wrap = "mx-auto max-w-6xl px-5 sm:px-8";
const h2 = "font-bold text-[1.375rem] leading-snug tracking-[-0.03em] text-ink sm:text-[2rem]";

function Header() {
  return (
    <header className={`${wrap} flex flex-wrap gap-x-3 min-h-16 items-center justify-between`}>
      <span className="flex items-center gap-2 text-[1.35rem] font-bold tracking-[-0.04em] text-ink">
        <Mark className="size-7" />
        나루
      </span>
      <nav aria-label="주요 메뉴" className="flex flex-wrap items-center gap-x-3 text-sm font-semibold text-ink-soft sm:gap-x-6 sm:text-base">
        <a href="#name" className="hidden py-3 hover:text-blue sm:block">나루 이야기</a>
        <a href={links.analyze} className="py-3 text-blue">기업분석</a>
        <a href={links.company("learn")} className="py-3 hover:text-blue">배우기</a>
        <a href={links.company("library")} className="py-3 hover:text-blue">내 분석</a>
      </nav>
    </header>
  );
}

function Hero() {
  return (
    <section aria-labelledby="hero-title">
      <div className={`${wrap} grid gap-4 pb-7 pt-5 sm:py-12 lg:grid-cols-[1.25fr_1fr] lg:items-center lg:gap-10`}>
        <h1 id="hero-title" className="font-bold text-[clamp(1.625rem,8.6vw,2.5rem)] leading-[1.23] tracking-[-0.045em] sm:text-[2.75rem] xl:text-[3.5rem]">
          기업의 가치,<br />
          <span className="text-blue">나도 계산할 수 있어요</span>
        </h1>
        <div>
          <p className="max-w-md text-lg leading-relaxed text-ink-soft">
            “이 과자, 더 많이 팔릴 것 같아.”<br />
            {process.env.NEXT_PUBLIC_NARU_GUEST==="1"
              ? "로그인 없이 질문에 답해 보세요. 내 생각이 회사의 이익을 얼마나 바꾸는지, 자료가 충분하면 한 주의 가치까지 볼 수 있어요."
              : "일상에서 떠올린 생각이 회사의 이익과 한 주의 가치를 얼마나 바꾸는지 직접 확인해 보세요."}
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-1">
            <a href={links.analyze} className="inline-flex min-h-12 items-center rounded-full bg-blue px-6 font-semibold text-white hover:bg-blue-deep">
              아는 회사로 시작하기
            </a>
            <a href="#demo" className="inline-flex min-h-11 items-center font-semibold text-blue hover:underline">
              먼저 연습하기 <span aria-hidden="true" className="ml-1">↓</span>
            </a>
          </div>
        </div>
      </div>
      <AnswerDemo rates={demoRates()} />
    </section>
  );
}

// 문구의 바탕은 소유자의 브랜드 기획 기록(2026-12-21) ‘한 사람이 나루를 건너는 과정’이다.
const CROSSING = [
  {
    when: "출발할 때",
    say: "“이 회사 신제품, 이번에는 꽤 잘 팔릴 것 같아.”",
    note: "기업분석을 해 본 적이 없어도 돼요. 제품을 써 봤거나 주변에서 본 것이면 충분해요.",
  },
  {
    when: "배를 탈 때",
    say: "“과자가 더 많이 팔릴까요? 한 봉지에 받는 값은 오를까요?”",
    note: "많이 팔리는 것과 비싸게 팔리는 것은 계산이 달라요. 그래서 나루가 하나씩 나눠 물어요.",
  },
  {
    when: "건넌 뒤",
    say: "“나는 값은 그대로고 판매량만 는다고 봤어. 더 팔아서 이익이 늘었고, 한 주의 가치도 높아졌어.”",
    note: "이렇게 말할 수 있으면 다 건넌 거예요. 답을 바꿔 다시 건너 봐도 좋아요.",
  },
];

function Purpose() {
  return (
    <section aria-labelledby="purpose-title" className="border-t border-line py-16 sm:py-24">
      <div className={wrap}>
        <div className="grid gap-x-16 gap-y-4 lg:grid-cols-2">
          <h2 id="purpose-title" className={h2}>
            내 생각을 내 말로
            <br />
            설명할 수 있게 만들었어요
          </h2>
          <div className="max-w-xl space-y-3 leading-relaxed text-ink-soft">
            <p>
              써 보니 좋아서, 요즘 자주 보여서. 어떤 회사가 잘될 것 같다는 생각은 누구나 해요. 그런데 정말 그렇게 되면
              회사가 얼마를 더 벌고 한 주의 가치는 왜 달라지는지, 혼자 따져 보기는 어려워요.
            </p>
            <p>나루는 그 사이를 쉬운 질문으로 이어 줘요. 내가 무엇을 예상했고 결과가 왜 달라졌는지 알게 되는 것이 목적이에요.</p>
          </div>
        </div>
        <ol className="mt-10 sm:mt-14">
          {CROSSING.map((c) => (
            <li key={c.when} className="grid gap-x-8 gap-y-1.5 border-t border-line py-6 md:grid-cols-[7rem_1.25fr_1fr] md:items-baseline">
              <span className="font-semibold text-blue">{c.when}</span>
              <p className="text-lg font-bold leading-snug tracking-[-0.02em] text-ink sm:text-xl">{c.say}</p>
              <p className="leading-relaxed text-ink-soft">{c.note}</p>
            </li>
          ))}
        </ol>
      </div>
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
                <span className="block font-bold text-[1.0625rem] leading-snug tracking-[-0.02em] text-ink group-hover:text-blue sm:text-xl">
                  {questions[code].question}
                </span>
                <span className="mt-1.5 block text-note text-muted">{companyName(code)}</span>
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
  { who: "나루가 정한 폭", what: "제품마다 다른 변화 폭", why: "실제 판매 기록이나 비슷한 시장의 과거 변화에서 폭을 정해요. 어디까지 가정했는지 함께 알려 드려요." },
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

function NameStory() {
  return (
    <section id="name" aria-labelledby="name-title" className="border-b border-line py-16 sm:py-24">
      <div className={`${wrap} grid gap-8 lg:grid-cols-2 lg:items-center lg:gap-16`}>
        {/* 이름에서 남긴 두 글자를 그대로 보여 준다 */}
        <p className="text-[3.5rem] font-bold leading-none tracking-[-0.05em] sm:text-[6rem] lg:text-[7rem]">
          <span className="text-[#7f8fae]">여의</span>
          <span className="text-blue">나루</span>
        </p>
        <div>
          <h2 id="name-title" className={h2}>
            왜 이름이 나루예요?
          </h2>
          <div className="mt-4 max-w-xl space-y-3 leading-relaxed text-ink-soft">
            <p>‘여의나루’에서 뒤의 두 글자를 따왔어요. 나루는 강을 건너려고 배를 타고 내리는 곳이에요.</p>
            <p>
              여의도의 증권사에는 회사의 앞날을 예상하고 한 주의 가치를 따져 보는 애널리스트들이 있어요. 그 일을 누구나
              직접 해 볼 수 있으면 좋겠다고 생각했어요.
            </p>
            <p>
              내 생각 하나로 출발해서, 이 회사의 가치를 왜 그렇게 봤는지 설명할 수 있는 곳까지 건너가요. 그래서 로고도
              돛단배예요.
            </p>
          </div>
        </div>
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
    title: "숫자만 보여 주지 않아요",
    body: "결과 곁에 그 숫자를 만든 내 답과 이유를 함께 보여 줘요.",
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
    <footer className="bg-blue-tint text-ink">
      <div className={`${wrap} py-14 sm:py-20`}>
        <p className="font-bold text-[1.375rem] leading-snug tracking-[-0.03em] sm:text-[2.125rem]">
          이제 내가 아는 회사의 가치를 계산해 볼까요?
        </p>
        <a
          href={links.analyze}
          className="mt-7 inline-flex min-h-13 items-center rounded-full bg-blue px-7 text-lg font-semibold text-white hover:bg-blue-deep"
        >
          가입 없이 시작하기
        </a>
        {process.env.NEXT_PUBLIC_NARU_GUEST==="1" && <a className="mt-5 block py-3 font-semibold text-blue underline" href="/privacy/">분석 기록과 설문 안내</a>}
        <p className="mt-14 max-w-2xl text-sm leading-relaxed text-ink-soft">
          나루는 투자 권유가 아니에요. 화면의 예상 실적과 한 주의 가치는 사용자의 답과 앱의 가정으로 계산한 값이에요. 실적
          자료는 금융감독원 OpenDART 정기보고서에서 가져왔어요.
        </p>
      </div>
    </footer>
  );
}
