import AnswerDemo from "@/components/AnswerDemo";
import { links } from "@/lib/links";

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
        <Features />
        <Steps />
        <Principles />
        <Closing />
      </main>
      <Footer />
    </>
  );
}

/* ───────────── 공통 조각 ───────────── */

// 로고: 드라이브 기획안 6번 시안 ‘살짝 기운 돛단배’를 벡터로 옮겼다. 색은 나루 파랑.
// 왼쪽 돛이 더 높고, 선체 윗변은 오른쪽이 약 7° 높다. 물결·그림자는 넣지 않는다.
const BOAT =
  "M14.6 7.3 15.6 16.6 9.6 17.7zM16.1 9.05 22.1 15.7 17.1 16.4zM6.8 20 25.4 17.8C24.6 22.4 20.5 24.4 16 24.7 11.5 25 8.6 23.2 6.8 20z";

// 앱 아이콘: 파란 사각형 안의 흰 배(배가 가로 약 58%, 세로 약 55%).
// 글자 옆 로고: 흰 바탕에 파란 배만, 배 높이는 글자 높이의 약 75%.
function Mark({
  className = "",
  bare = false,
}: {
  className?: string;
  bare?: boolean;
}) {
  if (bare) {
    return (
      <svg viewBox="6.3 6.8 19.6 18.4" aria-hidden="true" className={className}>
        <path d={BOAT} fill="#2459e7" stroke="#2459e7" strokeWidth=".5" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <rect width="32" height="32" rx="8" fill="#2459e7" />
      <path d={BOAT} fill="#fff" stroke="#fff" strokeWidth=".5" strokeLinejoin="round" />
    </svg>
  );
}

function PrimaryLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      className="inline-flex min-h-12 items-center justify-center rounded-full bg-blue px-6 text-base font-semibold text-white shadow-[0_6px_16px_-6px_rgb(36_89_231/0.55)] transition-colors hover:bg-[#1d4cc9]"
    >
      {children}
    </a>
  );
}

function SecondaryLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      className="inline-flex min-h-12 items-center justify-center rounded-full border border-blue/30 bg-paper/80 px-6 text-base font-semibold text-blue transition-colors hover:border-blue/60 hover:bg-blue-tint"
    >
      {children}
    </a>
  );
}

function SectionHead({
  id,
  title,
  lead,
  align = "center",
}: {
  id: string;
  title: string;
  lead: string;
  align?: "center" | "split";
}) {
  if (align === "split") {
    return (
      <div className="grid gap-4 md:grid-cols-[1fr_1.15fr] md:items-end md:gap-12">
        <h2
          id={id}
          className="text-[1.75rem] font-bold leading-tight tracking-[-0.03em] text-ink sm:text-4xl"
        >
          {title}
        </h2>
        <p className="text-[1.05rem] leading-relaxed text-muted">{lead}</p>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-2xl text-center">
      <h2
        id={id}
        className="text-[1.75rem] font-bold leading-tight tracking-[-0.03em] text-ink sm:text-4xl"
      >
        {title}
      </h2>
      <p className="mt-4 text-[1.05rem] leading-relaxed text-muted">{lead}</p>
    </div>
  );
}

/* ───────────── 머리글 ───────────── */

function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-paper/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-5 sm:px-8">
        <a
          href="#main"
          className="flex items-center gap-2 text-[1.35rem] font-bold tracking-[-0.04em] text-ink"
          aria-label="나루 처음으로"
        >
          <Mark bare className="h-[0.8em] w-[0.85em]" />
          나루
        </a>
        <nav aria-label="페이지 안내" className="ml-auto hidden md:block">
          <ul className="flex items-center gap-1 text-[0.95rem] font-medium text-ink-soft">
            <li>
              <a className="rounded-lg px-3 py-2 hover:text-blue" href="#how">
                쓰는 방법
              </a>
            </li>
            <li>
              <a
                className="rounded-lg px-3 py-2 hover:text-blue"
                href="#principles"
              >
                지키는 원칙
              </a>
            </li>
          </ul>
        </nav>
        <a
          href={links.simple}
          className="ml-auto inline-flex min-h-11 items-center rounded-full bg-ink px-5 text-[0.95rem] font-semibold text-white transition-colors hover:bg-ink-soft md:ml-0"
        >
          분석 시작하기
        </a>
      </div>
    </header>
  );
}

/* ───────────── 첫 화면 ───────────── */

function Hero() {
  return (
    <section
      aria-labelledby="hero-title"
      className="relative isolate overflow-hidden bg-gradient-to-b from-mist via-lilac/70 to-paper"
    >
      <div className="hero-grid pointer-events-none absolute inset-0 -z-10" />
      <div className="mx-auto max-w-4xl px-5 pt-20 text-center sm:px-8 sm:pt-28">
        <h1
          id="hero-title"
          className="text-[2.35rem] font-bold leading-[1.18] tracking-[-0.045em] text-ink sm:text-6xl sm:leading-[1.12]"
        >
          ‘잘될 것 같은데?’
          <br />
          그 생각을 숫자로 확인해요
        </h1>
        <p className="mx-auto mt-6 max-w-xl text-[1.08rem] leading-relaxed text-ink-soft sm:text-lg">
          회사 하나를 골라 일상어 질문에 답하면, 그 답이 예상 실적과 한 주의
          가치를 얼마나, 왜 바꾸는지 나루가 보여 줘요.
        </p>
        <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <PrimaryLink href={links.simple}>간단분석 시작하기</PrimaryLink>
          <SecondaryLink href={links.app}>기업 실적부터 보기</SecondaryLink>
        </div>
        <p className="mt-6 text-sm text-muted">
          가입 없이 바로 쓸 수 있고, 분석 기록은 내 브라우저에만 저장돼요.
        </p>
      </div>
      <div
        id="demo"
        className="mx-auto mt-14 max-w-6xl scroll-mt-20 px-5 pb-24 sm:mt-16 sm:px-8"
      >
        <p className="mb-5 text-center text-[1rem] font-medium text-ink-soft">
          가상 회사로 직접 눌러 보세요. 답 하나가 한 주의 가치까지 어떻게
          이어지는지 바로 보여 줘요.
        </p>
        <AnswerDemo />
      </div>
    </section>
  );
}

/* ───────────── 기능 카드 ───────────── */

function Features() {
  return (
    <section
      aria-labelledby="features-title"
      className="bg-wash px-5 py-24 sm:px-8"
    >
      <div className="mx-auto max-w-6xl">
        <SectionHead
          id="features-title"
          align="split"
          title="어려운 말 대신, 내가 아는 것으로"
          lead="매출과 이익은 알지만 기업가치평가는 낯선 분을 위해 만들었어요. 질문은 쉽게, 계산은 한 번씩만."
        />

        <ul className="mt-14 grid gap-5 md:grid-cols-3">
          <FeatureCard
            title="회사의 대표 모습으로 물어요"
            body="공시 용어나 지역·부문 구분 대신, 그 회사 하면 떠오르는 제품과 서비스로 물어요. 답은 회사 전체 매출에 한 번 적용해요."
          >
            <div className="rounded-xl border border-line bg-paper p-4">
              <p className="text-sm font-medium text-muted">예: 오리온</p>
              <p className="mt-1.5 text-[0.95rem] font-semibold leading-snug text-ink">
                2년 뒤에는 초코파이·포카칩 같은 오리온 과자를 사 먹는 사람이
                지금보다 많아질까요?
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5" aria-hidden="true">
                {["조금 줄어요", "비슷해요", "조금 늘어요"].map((t, i) => (
                  <span
                    key={t}
                    className={`rounded-lg border px-2.5 py-1 text-sm font-medium ${
                      i === 2
                        ? "border-blue bg-blue text-white"
                        : "border-line text-ink-soft"
                    }`}
                  >
                    {t}
                  </span>
                ))}
              </div>
            </div>
          </FeatureCard>

          <FeatureCard
            title="판매량과 값은 따로 물어요"
            body="‘더 많이 팔릴까’와 ‘더 비싸게 팔까’는 다른 생각이에요. 두 답을 하나의 성장률로 뭉치지 않고 같은 매출에 한 번씩 곱해요."
          >
            <div className="rounded-xl border border-line bg-paper p-4 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-ink-soft">사는 사람</span>
                <span className="rounded-md bg-up-tint px-2 py-0.5 font-semibold text-up">
                  +10%
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between gap-3">
                <span className="text-ink-soft">값</span>
                <span className="rounded-md bg-down-tint px-2 py-0.5 font-semibold text-down">
                  −5%
                </span>
              </div>
              <div className="mt-3 border-t border-line pt-3">
                <p className="text-sm text-muted">이 사업의 매출</p>
                <p className="mt-0.5 font-semibold text-ink">
                  1.10 × 0.95 − 1 = +4.5%
                </p>
              </div>
            </div>
          </FeatureCard>

          <FeatureCard
            title="근거까지 리포트로 남겨요"
            body="내가 고른 방향, 앱이 정한 숫자와 그 이유, 공시 출처를 나눠서 적어요. 나중에 다시 읽어도 무엇을 예상했는지 알 수 있어요."
          >
            <dl className="rounded-xl border border-line bg-paper p-4 text-sm">
              {[
                ["내가 고른 방향", "조금 늘어요"],
                ["앱이 정한 숫자", "+5% (‘조금’은 5%로 계산)"],
                ["실적 출처", "OpenDART 정기보고서"],
              ].map(([k, v], i) => (
                <div
                  key={k}
                  className={`grid grid-cols-[6.5rem_1fr] gap-2 py-1.5 ${
                    i ? "border-t border-line-soft" : ""
                  }`}
                >
                  <dt className="text-muted">{k}</dt>
                  <dd className="font-medium text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          </FeatureCard>
        </ul>
      </div>
    </section>
  );
}

function FeatureCard({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children: React.ReactNode;
}) {
  return (
    <li className="flex flex-col rounded-3xl border border-line bg-gradient-to-b from-mist/70 to-paper p-6">
      <div>{children}</div>
      <h3 className="mt-6 text-lg font-bold tracking-[-0.02em] text-ink">
        {title}
      </h3>
      <p className="mt-2 leading-relaxed text-muted">{body}</p>
    </li>
  );
}

/* ───────────── 쓰는 순서 ───────────── */

const STEPS = [
  {
    title: "회사를 골라요",
    body: "공시 실적으로 회사가 어떻게 돈을 버는지, 최근 1년 실적이 어땠는지 먼저 봐요.",
  },
  {
    title: "내 생각으로 답해요",
    body: "일상어 질문에 ‘조금 늘어요’처럼 방향만 골라요. 모르는 건 건너뛰어도 돼요.",
  },
  {
    title: "바뀐 결과를 확인해요",
    body: "예상 실적과 한 주의 가치, 답 하나를 바꿨을 때의 차이와 이유를 봐요.",
  },
  {
    title: "리포트로 남겨요",
    body: "내 예상과 계산 근거를 웹 리포트와 PDF로 정리해 다시 열어 봐요.",
  },
];

function Steps() {
  return (
    <section
      aria-labelledby="how-title"
      id="how"
      className="scroll-mt-20 px-5 py-24 sm:px-8"
    >
      <div className="mx-auto max-w-6xl">
        <SectionHead
          id="how-title"
          align="split"
          title="네 단계면 끝나요"
          lead="숫자를 직접 입력하지 않아도 돼요. 방향을 고르면 계산은 나루가 해요."
        />
        <ol className="mt-14 grid gap-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
          {STEPS.map((s, i) => (
            <li key={s.title} className="border-t-2 border-blue/25 pt-5">
              <span className="text-[0.95rem] font-bold text-blue">
                {i + 1}단계
              </span>
              <h3 className="mt-2 text-lg font-bold tracking-[-0.02em] text-ink">
                {s.title}
              </h3>
              <p className="mt-2 leading-relaxed text-muted">{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ───────────── 원칙 ───────────── */

const PRINCIPLES = [
  {
    title: "주가를 맞히려 하지 않아요",
    body: "한 주의 가치는 내 가정에 따른 계산값이에요. 실제 주가 예측이나 사고팔 신호로 보여 주지 않아요.",
  },
  {
    title: "사실과 가정을 나눠 보여 줘요",
    body: "공시된 숫자, 내가 고른 답, 앱이 둔 가정을 구분해서 적어요. 가정에는 왜 그렇게 두었는지 이유를 함께 써요.",
  },
  {
    title: "같은 생각을 두 번 넣지 않아요",
    body: "판매량이 늘 거라는 생각과 비용이 줄 거라는 생각을 모두 매출 증가로 처리하지 않아요. 각각 맞는 자리에 한 번씩만 넣어요.",
  },
  {
    title: "출처와 기준일을 밝혀요",
    body: "공시에서 가져온 숫자에는 어디서 가져왔는지, 언제 기준인지 함께 적어요.",
  },
];

function Principles() {
  return (
    <section
      aria-labelledby="principles-title"
      id="principles"
      className="scroll-mt-20 bg-ink px-5 py-24 text-white sm:px-8"
    >
      <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
        <div>
          <h2
            id="principles-title"
            className="text-[1.75rem] font-bold leading-tight tracking-[-0.03em] sm:text-4xl"
          >
            숫자를 다룰 때
            <br />
            나루가 지키는 것
          </h2>
          <p className="mt-4 max-w-sm text-[1.05rem] leading-relaxed text-white/75">
            정확한 예측보다, 내 생각이 결과를 어느 방향으로 왜 움직이는지
            이해하는 데 집중해요.
          </p>
        </div>
        <ul className="grid gap-x-10 gap-y-9 sm:grid-cols-2">
          {PRINCIPLES.map((p) => (
            <li key={p.title} className="border-t border-white/15 pt-5">
              <h3 className="text-lg font-semibold tracking-[-0.02em]">
                {p.title}
              </h3>
              <p className="mt-2 leading-relaxed text-white/75">{p.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ───────────── 마무리 ───────────── */

function Closing() {
  return (
    <section aria-labelledby="closing-title" className="px-5 py-24 sm:px-8">
      <div className="mx-auto max-w-4xl rounded-[2rem] bg-gradient-to-br from-mist via-lilac to-paper px-6 py-16 text-center ring-1 ring-line sm:px-12">
        <h2
          id="closing-title"
          className="text-[1.75rem] font-bold leading-tight tracking-[-0.03em] text-ink sm:text-4xl"
        >
          관심 있는 회사 하나로 시작해 보세요
        </h2>
        <p className="mx-auto mt-4 max-w-lg text-[1.05rem] leading-relaxed text-muted">
          다 끝나면 ‘내가 무엇을 예상했고, 그 생각이 결과를 어떻게 바꿨는지’
          내 말로 설명할 수 있을 거예요.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <PrimaryLink href={links.simple}>간단분석 시작하기</PrimaryLink>
          <SecondaryLink href={links.app}>기업 실적부터 보기</SecondaryLink>
        </div>
      </div>
    </section>
  );
}

/* ───────────── 바닥글 ───────────── */

function Footer() {
  return (
    <footer className="border-t border-line px-5 py-10 sm:px-8">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 text-sm text-muted sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-center gap-2 font-semibold text-ink">
          <Mark bare className="h-[0.8em] w-[0.85em]" />
          나루
        </div>
        <div className="max-w-xl space-y-1.5 leading-relaxed sm:text-right">
          <p>
            나루는 투자 권유가 아니에요. 화면의 예상 실적과 한 주의 가치는
            사용자의 답과 앱의 가정으로 계산한 값이에요.
          </p>
          <p>실적 자료 출처: 금융감독원 OpenDART 정기보고서</p>
        </div>
      </div>
    </footer>
  );
}
