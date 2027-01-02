import {notFound} from "next/navigation";

export default function Privacy(){
  if(process.env.NEXT_PUBLIC_NARU_GUEST!=="1")notFound();
  const email=process.env.NEXT_PUBLIC_NARU_CONTACT;
  const privateTest=process.env.NEXT_PUBLIC_NARU_PRIVATE==="1";
  const beta=process.env.NEXT_PUBLIC_NARU_BETA==="1";
  const effective=process.env.NEXT_PUBLIC_NARU_EFFECTIVE_DATE;
  const transfer=process.env.NEXT_PUBLIC_NARU_TRANSFER_NOTICE?.trim();
  const heading="mb-2 mt-9 scroll-mt-6 text-xl font-bold";
  if(process.env.NEXT_PUBLIC_NARU_ANALYSIS_ONLY==="1") return <main className="mx-auto max-w-2xl px-5 pb-20 pt-8 text-lg leading-relaxed text-ink">
    <a className="inline-block py-3 font-bold text-blue underline" href="/analyze/">나루 기업분석으로 돌아가기</a>
    <h1 className="mt-4 text-3xl font-bold">개인정보 처리방침</h1>
    <p className="mt-3">나루 공개 베타에서는 로그인이나 설문 참여 없이 기업을 분석하고 리포트를 받을 수 있어요. 이 버전에서는 설문을 받지 않아요.</p>
    <h2 className={heading}>내 기기에 남는 내용</h2>
    <p>분석 중인 답은 현재 탭에서 사용해요. 직접 저장한 분석과 메모, 평가법 안내를 본 기록은 이 브라우저에 남아요. 분석 결과나 메모를 나루 서버로 전송하지 않아요.</p>
    <p className="mt-3"><a className="underline" href="/analyze/#library">내 분석</a>에서 저장한 분석을 지울 수 있어요. 브라우저에서 사이트 데이터를 지우면 이 기기의 기록도 모두 사라져요.</p>
    <h2 className={heading}>웹사이트와 회사 로고</h2>
    <p>사이트 제공과 보안을 위해 접속할 때 Cloudflare, Inc.에 IP 주소, 요청한 파일, 접속 시각과 브라우저 정보가 전달돼요. 요청한 파일명에 종목코드가 포함될 수 있어요.</p>
    <p className="mt-3">화면에 보이는 회사의 로고를 불러올 때 Logo.dev에 IP 주소, 브라우저 정보와 회사 식별 정보가 전달될 수 있어요. 분석에 답한 내용은 보내지 않아요.</p>
    <h2 className={heading}>처리와 문의</h2>
    <p>문의 메일을 보내면 Google LLC의 Gmail을 통해 발신 주소와 문의 내용이 전달돼요. 운영팀은 문의 처리와 회신에만 사용하고 처리가 끝나면 받은 메일과 답장 사본을 삭제해요.</p>
    <p className="mt-3">해당 서비스는 미국을 포함한 여러 국가에서 정보를 처리할 수 있어요. 접속 정보 처리를 원하지 않으면 이용을 중단할 수 있어요.</p>
    <p className="mt-3">열람·정정·삭제·처리정지와 관련한 문의는 나루 운영팀에 보내 주세요. 비밀번호나 계좌 정보는 보내지 마세요.</p>
    <a className="inline-block py-3 font-bold text-blue underline" href={"mailto:"+email}>{email}</a>
    <footer className="mt-8 border-t border-line pt-5 text-base text-ink-soft">시행일 {effective}<br/><a href="/sources/" className="inline-block py-3 underline">기업별 자료 출처와 이용 안내</a></footer>
  </main>;
  return <main className="mx-auto max-w-2xl px-5 pb-20 pt-8 text-lg leading-relaxed text-ink [overflow-wrap:anywhere]">
    <a className="inline-block py-3 font-bold text-blue" href="/analyze/">나루 기업분석으로 돌아가기</a>
    <h1 className="mt-4 text-3xl font-bold">개인정보 처리방침</h1>
    <p className="mt-3">나루 운영팀은 회원 가입이나 증권 계좌를 요구하지 않아요. {privateTest?"비공개 테스트에는 Cloudflare 이메일 인증이 필요해요. 설문에 참여하지 않아도 분석과 리포트를 이용할 수 있어요.":"로그인이나 설문 참여 없이 분석하고 리포트를 받을 수 있어요."}</p>
    <p className="mt-4 rounded-2xl bg-blue-tint p-4"><strong>분석 결과와 메모는 이 브라우저에 남아요.</strong><br/>설문은 {privateTest?"직접 동의해 보낼 때만":"항목을 선택하면 바로"} 접수하고 30일간 보관해요.</p>
    <nav className="mt-3 flex flex-wrap gap-x-5 font-semibold text-blue" aria-label="방침 바로가기">
      <a className="py-3 underline" href="#survey">설문 항목</a>
      <a className="py-3 underline" href="#withdraw">응답 관리</a>
      <a className="py-3 underline" href="#contact">문의</a>
    </nav>
    <h2 className={heading}>이 브라우저에 남는 내용</h2>
    <p>분석 중인 답은 현재 탭에서 사용해요. 직접 저장한 분석과 메모, 평가법 안내를 본 기록은 브라우저에 남고 다른 기기로 자동 전송되지 않아요. <a className="underline" href="/analyze/#library">내 분석</a>에서 저장한 분석을 지울 수 있어요. 사이트 데이터를 지우면 이 기기의 기록과 설문 접수 기록도 사라져요.</p>
    <h2 id="survey" className={heading}>설문을 보내면</h2>
    <p>{privateTest?"질문을 개선하기 위해 만 14세 이상이 직접 동의한 응답만 받아요.":"질문을 개선하기 위한 선택 설문이에요. 목록에서 항목을 누르면 바로 전송돼요."} 보내지 않아도 모든 분석 기능을 쓸 수 있어요.</p>
    <ul className="mt-3 list-disc space-y-2 pl-5">
      <li>회사 코드와 질문 버전, 가장 어려웠던 질문 하나 또는 ‘없었어요’를 받아요.{beta&&!privateTest&&" 결과를 얼마나 이해했는지도 따로 물어요. 두 문항 중 답한 항목만 보내요."}</li>
      <li>{privateTest?"동의와 나이 확인 여부를 검사하고 ":"나이 정보는 받지 않아요. "}안내 버전, 접수·만료 시각을 기록해요. 중복 방지와 이전 응답의 철회를 위한 임시 키는 서버에서 해시값으로 바꿔 보관해요.</li>
      <li>이름, 연락처, IP 주소, 실적 전망, 분석 결과와 메모는 설문 DB에 저장하지 않아요. 운영자는 관리자 화면에서 질문별 집계를 확인해요.</li>
    </ul>
    <p className="mt-3">접수 후 30일이 지나면 집계에서 제외하고 매시간 만료된 응답을 삭제해요. 이 브라우저에는 선택한 항목과 임시 키가 남아요. 접수를 확인하지 못한 경우 최대 31일을 기준으로 서버 시간을 확인한 후 기록을 정리해요.</p>
    <h2 id="withdraw" className={heading}>설문 응답 관리</h2>
    {beta&&!privateTest&&<p>새 설문은 항목을 누르면 바로 전송되며 앱에서 변경하거나 취소할 수 없어요. 이전에 철회가 가능하다고 안내받은 설문에는 아래 방법을 이용하세요.</p>}
    <p>철회할 수 있는 응답은 보낸 브라우저에서 <a className="underline" href="/analyze/#library">내 분석 → 보낸 설문 → 철회하고 삭제하기</a>를 선택하세요. 분석만 지워도 설문은 남아요. 사이트 데이터를 먼저 지우면 응답을 찾기 어려워요.</p>
    <p className="mt-3">철회가 확인되면 설문 내용과 접수 기록을 지워요. 늦게 도착한 전송 요청을 막기 위해 키의 해시값과 만료 시각만 최대 하루 남겨요.</p>
    <h2 className={heading}>사이트 접속과 보안</h2>
    <p>접속할 때마다 사이트 제공과 보안을 위해 IP 주소, 요청한 파일, 접속 시각, 브라우저 정보 등이 Cloudflare로 전달돼요. 분석하는 회사에 따라 요청 파일 이름에 종목코드가 포함될 수 있어요.</p>
    <p className="mt-3">비공개 시험 화면은 이메일 인증을, 설문 관리자 화면은 별도 비밀번호를 사용해요. 로그인 상태를 확인할 때 쿠키를 사용해요. 브라우저에서 쿠키를 차단하면 인증이 필요한 화면은 열리지 않을 수 있어요. 관리자 화면은 로그인한 운영자만 이용할 수 있고 통신은 암호화해요.</p>
    <h2 className={heading}>처리 위탁과 해외 처리</h2>
    <p>Cloudflare, Inc.가 웹사이트 제공과 보안, 인증, 설문 저장을 맡아요. 접속과 인증, 설문 전송 시 해당 정보가 암호화된 연결로 전달돼요. 무료 플랜의 설문 DB 복구용 사본에는 삭제 전 기록이 최대 7일 남을 수 있어요.</p>
    <p className="mt-3">이메일 문의를 보내면 Google LLC의 Gmail을 통해 발신 주소와 문의 내용이 전달돼요. 운영팀은 문의 처리와 회신에만 사용하고 처리가 끝나면 받은 메일과 답장 사본을 삭제해요.</p>
    <p className="mt-3">회사 로고를 불러올 때 Logo.dev에 IP 주소, 브라우저 정보와 회사 식별 정보가 전달될 수 있어요. 설문 응답과 분석 결과는 전달하지 않아요.</p>
    <p className="mt-3">이 서비스들은 미국을 포함한 여러 국가에서 정보를 처리할 수 있어요. 사이트 접속 정보 처리를 원하지 않으면 접속을 중단할 수 있어요. 설문과 문의는 보내지 않아도 돼요. 나루는 응답을 판매하거나 광고·투자 권유에 이용하지 않아요.</p>
    {beta&&<p className="mt-3">{transfer||"국외 처리 국가와 보관 조건을 확정하기 전까지 공개 설문은 받지 않아요."}</p>}
    <h2 id="contact" className={heading}>권리 행사와 문의</h2>
    <p>본인이나 대리인은 열람·정정·삭제·처리정지·동의 철회를 요청할 수 있어요. 요청을 확인한 뒤 처리 결과나 처리하기 어려운 이유를 회신해요. 비밀번호, 계좌 정보나 철회용 키는 보내지 마세요.</p>
    <p className="mt-3">나루 운영팀 · 개인정보 보호 및 고충 처리<br/>{email?<a className="inline-block py-3 font-bold text-blue underline" href={"mailto:"+email}>{email}</a>:"내부 시험용"}</p>
    <p>개인정보 침해 상담은 국번 없이 118, 분쟁 조정은 1833-6972로 신청할 수 있어요.</p>
    {beta&&<footer className="mt-8 border-t border-line pt-5 text-base text-ink-soft">
      <p>{effective&&transfer?"시행일 "+effective:"출시 전 검토 중 · 공개 시행일 미정"} · 설문 안내 버전 {privateTest?2:3}</p>
      <a href="/sources/" className="inline-block py-3 underline">기업별 자료 출처와 이용 안내</a>
    </footer>}
  </main>;
}
