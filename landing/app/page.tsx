import AnswerDemo from "@/components/AnswerDemo";
import StartCompany from "@/components/StartCompany";
import {invited} from "@/lib/cohort";
import Mark from "@/components/Mark";
import { links } from "@/lib/links";
import { companyName, firstQuestions, demoRates } from "@/lib/questions.server";

export default function Home() {
  return (
    <>
      <a
        href="#main"
        className="fixed left-4 top-4 z-50 pointer-events-none opacity-0 focus:pointer-events-auto rounded-lg bg-paper px-4 py-3 focus:opacity-100"
      >
        본문으로 건너뛰기
      </a>
      <Header />
      <main id="main">
        <Hero />
        <AnswerDemo rates={demoRates()} />
        <ReportParts />
        <NameStory />
      </main>
      <Closing />
    </>
  );
}

const wrap = "mx-auto max-w-6xl px-5 sm:px-8";
const h2 = "font-bold text-[1.375rem] leading-snug tracking-[-0.03em] text-ink sm:text-[2rem]";

function Header() {
  return (
    <header className={`${wrap} naru-top border-b border-line flex flex-wrap gap-x-2 gap-y-1 min-h-16 short:min-h-12 py-2 items-center justify-between`}>
      <span className="flex items-center gap-2 text-[1.35rem] font-bold tracking-[-0.04em] text-ink">
        <Mark className="size-7" />
        나루
      </span>
      <nav aria-label="주요 메뉴" className="naru-tabs">
        <a href="#name" className="max-sm:hidden">나루 이야기</a>
        <a href={links.analyze} className="naru-primary">기업분석</a>
        <a href={links.company("learn")}><span className="naru-full-label">밸류에이션 기법</span><span className="naru-short-label">평가법</span></a>
        <a href={links.company("library")}>내 분석</a>
      </nav>
    </header>
  );
}

function Hero() {
  const studies = Object.entries(firstQuestions())
    .filter(([code]) => invited(code))
    .map(([code, q]) => ({ code, name: companyName(code), products: q.products }))
    .sort((a, b) => a.name.localeCompare(b.name, "ko"));

  return (
    <section aria-labelledby="hero-title" className={`${wrap} naru-launch`}>
      <div className="naru-headline">
        <h1 id="hero-title">
          내가 아는 회사,<br />
          <span className="text-blue">한 주의 가치는?</span>
        </h1>
        <p>
          제품이 얼마나 팔릴지 예상해 보세요.<br />
          나루가 매출부터 한 주의 가치까지 계산해요.
        </p>
        <svg aria-hidden="true" viewBox="0 0 340 142" fill="none" className="naru-paper-sail">
          <path className="naru-course" d="M2 128 81 109 130 120 194 94 243 101" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          <g className="naru-skiff">
            <path d="M230 78 263 3 267 70Z" fill="currentColor" />
            <path d="M263 3 249 74 267 70Z" fill="var(--color-blue-deep)" />
            <path d="M271 16 311 59 275 68Z" fill="currentColor" opacity=".5" />
            <path d="M271 16 284 66 275 68Z" fill="currentColor" opacity=".72" />
            <path d="M214 89 327 65Q313 104 257 104Q231 104 214 89Z" fill="currentColor" />
            <path d="M214 89 327 65 246 94Z" fill="var(--color-blue-deep)" />
          </g>
        </svg>
      </div>
      <StartCompany studies={studies} />
    </section>
  );
}

function ReportParts() {
  return (
    <section aria-labelledby="report-title" className="bg-wash py-8 sm:py-12">
      <div className={wrap}>
        <h2 id="report-title" className={h2}>내 답에서 한 주의 가치까지</h2>
        <ol className="mt-6 grid gap-5 leading-relaxed md:grid-cols-3 md:gap-10">
          {[
            ["제품의 앞날을 예상해요", "판매량이 늘지, 가격이 오를지 골라요. 잘 모르는 항목은 기존 수준으로 계산해요."],
            ["실적이 어떻게 바뀌는지 봐요", "나루가 과거 자료를 참고해 변화 폭을 정해요. 매출에서 비용을 빼면 얼마가 남는지 확인해요."],
            ["내 리포트를 받아요", "예상 실적이 한 주의 가치로 이어지는 과정을 담았어요. 다른 답을 골랐을 때와도 비교할 수 있어요."]
          ].map(([label,text],i)=><li key={label}>
            <h3 className="text-lg font-bold"><span className="mr-2 text-blue">{i+1}.</span>{label}</h3>
            <p className="mt-1 text-pretty text-ink-soft">{text}</p>
          </li>)}
        </ol>
      </div>
    </section>
  );
}

function NameStory() {
  return (
    <section id="name" aria-labelledby="name-title" className="border-b border-line py-9 sm:py-14">
      <div className={`${wrap} grid gap-8 md:grid-cols-[2fr_3fr] md:items-center md:gap-12`}>
        {/* 이름에서 남긴 두 글자를 그대로 보여 준다 */}
        <p className="text-[min(15vw,7rem)] font-bold leading-none tracking-[-0.04em]">
          <span className="text-[#62769d]">여의</span>
          <span className="text-blue">나루</span>
        </p>
        <div>
          <h2 id="name-title" className={h2}>
            왜 이름이 나루예요?
          </h2>
          <div className="mt-4 max-w-xl space-y-3 leading-relaxed text-ink-soft">
            <p>여의도에서 기업을 분석하는 사람들이 하는 일을 누구나 경험할 수 있으면 좋겠다고 생각했어요.</p>
            <p>강을 건너기 위해 배를 타는 곳, ‘여의나루’에서 이름을 따왔어요. 익숙한 제품에서 출발해 한 주의 가치까지 직접 계산해 보세요.</p>
          </div>
        </div>
      </div>
    </section>
  );
}

function Closing() {
  return (
    <footer className="bg-blue-tint text-ink">
      <div className={`${wrap} py-8 sm:py-12`}>
        <p className="font-bold text-[1.375rem] leading-snug tracking-[-0.03em] sm:text-[2.125rem]">
          어떤 회사부터 살펴볼까요?
        </p>
        <a
          href={links.analyze}
          className="mt-4 inline-flex min-h-13 items-center rounded-[10px] bg-blue px-7 text-lg font-semibold text-white hover:bg-blue-deep"
        >
          가입 없이 시작하기
        </a>
        {process.env.NEXT_PUBLIC_NARU_GUEST==="1" && <a className="mt-5 block py-3 font-semibold text-blue underline" href="/privacy/">개인정보 처리방침</a>}
        <p className="mt-6 max-w-2xl text-sm leading-relaxed text-ink-soft">
          나루는 투자 권유가 아니에요. 화면의 예상 실적과 한 주의 가치는 사용자의 답과 앱의 가정으로 계산한 값이에요. 실적
          자료는 금융감독원 OpenDART 정기보고서에서 가져왔어요.
        </p>
      </div>
    </footer>
  );
}
