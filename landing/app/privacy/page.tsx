import {notFound} from "next/navigation";

export default function Privacy(){
  if(process.env.NEXT_PUBLIC_NARU_GUEST!=="1")notFound();
  const email=process.env.NEXT_PUBLIC_NARU_CONTACT;
  return <main className="mx-auto max-w-2xl px-5 pb-20 pt-8 text-lg leading-relaxed text-ink">
    <a className="inline-block py-3 font-bold text-blue" href="/analyze/">나루 기업분석으로 돌아가기</a>
    <h1 className="mt-4 text-3xl font-bold">분석 기록과 설문 안내</h1>
    <p className="mt-3">로그인이나 설문 참여 없이 분석하고 리포트를 받을 수 있어요.</p>
    <h2 className="mb-2 mt-8 text-xl font-bold">이 브라우저에 남는 내용</h2>
    <p>분석 중인 답은 현재 탭에, 저장한 분석과 메모는 이 브라우저에 남아요. 다른 기기로 옮겨지지 않아요. 공용 기기에서는 사용 후 <a className="underline" href="/analyze/#library">내 분석</a>에서 삭제해 주세요.</p>
    <h2 className="mb-2 mt-8 text-xl font-bold">설문을 보내면</h2>
    <p>만 14세 이상이 직접 동의하고 보낸 설문만 받아요. 질문 개선을 위해 회사 코드, 질문 버전과 어려웠던 질문 한 개 또는 ‘없었어요’, 안내 버전, 접수 시각과 임시 키를 사용해요. 전망, 메모, 이름이나 연락처는 설문에 포함하지 않아요.</p>
    <p className="mt-3">서버에서는 임시 키를 변환해서 저장해요. 접수 후 30일이 지나면 집계에서 빼고 매시간 만료된 응답을 지워요. 이 브라우저에는 선택한 항목과 철회용 키가 남아요. 접수 확인을 받지 못한 경우 최대 31일을 기준으로 서버 시간을 확인한 후 기록을 정리해요.</p>
    <h2 className="mb-2 mt-8 text-xl font-bold">철회하려면</h2>
    <p>설문을 보낸 브라우저에서 <a className="underline" href="/analyze/#library">내 분석 → 보낸 설문 → 철회하고 삭제하기</a>를 선택하세요. 분석을 지워도 설문은 따로 남아요. 브라우저 데이터를 먼저 지우면 보낸 응답을 찾기 어려워요.</p>
    <p className="mt-3">철회가 확인되면 설문 내용을 지워요. 늦게 도착한 요청으로 다시 접수되지 않도록 변환한 키와 만료 시각만 최대 하루 남겨요.</p>
    <h2 className="mb-2 mt-8 text-xl font-bold">사이트 운영과 문의</h2>
    <p>사이트 제공과 보안, 설문 처리를 위해 Cloudflare를 사용하면 접속 정보와 설문이 해외에서 처리될 수 있어요. 사이트 요청에는 IP 주소, 요청한 파일과 접속 시각 등이 포함돼요. 복구용 사본에는 삭제 전 기록이 무료 플랜 기준 최대 7일 남을 수 있어요.</p>
    <p className="mt-3">나루 운영팀 · {email?<a className="underline" href={"mailto:"+email}>{email}</a>:"공개 전 내부 시험용 안내예요."}</p>
  </main>;
}
