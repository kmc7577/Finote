# 나루 Q5.67–69 · 비회원 공개 후보 검증

기준은 Q5.66 비공개판 cbb507c다. 이 디렉터리에서 배포, 도메인 연결, 계정 변경을 수행하지 않는다. Q5.66의 전체 접근 제한과 별도 DB를 보존한다. 운영자는 공개 전 최신 조건과 실제 배포 대상을 다시 확인한다.

## Q5.67 · 출처와 설문

- 기업별 질문, 방향별 변화율과 사용 통계표를 기존 대장과 대조한다. 분석 하단 및 개인정보 화면에서 /sources/로 이동한다. 공시 접수번호, 통계 작성기관, 확인 가능한 조회일, 가공 사실과 두 글꼴의 사용 조건을 제공한다. PDF에는 실제 문항에 사용된 ECOS 표 번호와 교육용 계산임을 표시한다.
- 한국은행 [2025년 12월 22일 보도자료](https://www.bok.or.kr/portal/bbs/B0000501/view.do?menuNo=201264&nttId=10095267) 요약, 본문 17쪽과 통계편 28쪽을 ECOS 1.6.1.2.1과 연결했다. NICE 표본에 기초한 집계이며 나루는 개인 신용기록을 받지 않는다. 기존 근거 파일은 바꾸지 않는다.
- 공개 전 별도 검토가 필요한 자료와 통계별 조건은 verify.py의 rights.csv, external.csv, ecos.csv에 담는다. 이 결과는 허가 목록이 아니다. 금융위 문의는 이번 작업 범위에서 제외했다. 단순 출처 명시만으로 제3자 권리가 해결되지는 않는다. 개인별 리서치 원문이나 원자료 파일을 배포하지 않는다. 브라우저용 계산 파일은 다운로드될 수 있으므로 가공값과 근거 문구도 검토한다.
- 설문 선택은 분석·PDF와 별개다. 만 14세 이상과 참여 동의를 확인한다. 난이도 응답 한 개 또는 없음만 받아 최근 30일 접수 건수를 센다. 같은 사람이 여러 건을 보낼 수 있다. 새 안내 버전은 difficulty-2다. Q5.66에는 difficulty-1을 유지한다. 기존 접수는 버전이 달라도 철회할 수 있다.
- 개인정보 안내와 실제 처리를 맞춘다. 운영 주체 및 문의처, 호스팅과 문의 이메일의 수탁자·처리 국가·항목·전송 시점과 방법·목적·보관 기간·거부 방법과 효과·법적 근거를 확인한다. 국외 이전에 별도 동의가 필요한 상황에서는 이를 구현하기 전까지 수집을 열지 않는다. 일반 웹 요청의 IP 처리도 포함한다. 메일 답변 후 삭제, 접근 관리, 위탁과 백업 관리는 운영 기록으로 확인한다.

## Q5.68 · 분리와 허용 조건

1. 비회원용 별도 호스트와 별도 Worker, 빈 D1을 쓴다. 예시 설정에는 실제 자원 식별자나 경로가 없다. workers.dev와 별도 미리보기는 끈다. 모든 요청은 Worker를 먼저 거친다. HTTPS 원본 하나만 허용한다. 분석에는 로그인과 설문 동의가 필요 없다.
2. 관리자 전용 Access 앱이 같은 호스트의 /admin, /admin/*, /api/admin, /api/admin/*를 전부 보호하게 설정한다. 소유자 한 명만 허용한다. 앱 식별자, 팀, 허용 이메일을 서버에서 설정한다. Worker에서도 서명·발급자·만료·대상·이메일을 확인한다. LOCAL_ADMIN_KEY는 운영 금지다. 실제 소유자 이메일 일회용 코드 확인과 외부 비회원 대조는 공개 전 별도 인증이 필요하다.
3. 기본값은 closed다. 확인된 결과물의 SHA-256 목록을 별도로 보존하고 배포 직전 다시 대조한다. 승인한 해시를 BUILD_REVIEW에 따로 지정해 BUILD_HASH와 일치하도록 한다. 두 환경 변수 비교는 파일 검증 자체를 대신할 수 없다. STAGE=guest200, RELEASE=reviewed, PUBLIC_ORIGIN, D1과 ASSETS, BUDGET이 필요하다. 검토되지 않은 공개 자산을 직접 제공하는 대체 경로를 만들지 않는다.
4. 설문은 기본 꺼짐이다. 실제 고지와 시행일을 넣어 새로 빌드한 뒤 승인한 결과물만 사용한다. 빈 문자열이나 이전 빌드에 사후 설정을 추가해도 접수되지 않아야 한다. 설문 수집은 관리자 인증 설정, 정리 작업 상태, SURVEY_ENABLED=1을 추가로 요구한다. 접수 실패와 철회 미확인 상태를 구분한다.
5. 요청 키에는 이메일과 IP를 넣지 않는다. BUDGET은 지역·동작별 60초 90회 수준의 완화 장치다. 전역 신규 설문 상한은 D1에서 분당 30건과 UTC 하루 500건이다. 응답 수는 방문자 수가 아니다. 요청량 자체를 보증하지 않는다. 관리자는 트래픽과 읽기·쓰기 한도, 429·503을 확인한다. 상한 소진으로 철회가 일시 실패하면 영수증을 보존하고 재시도한다.

## Q5.69 · 장애 대응 순서

- 접수만 중지하려면 SURVEY_ENABLED=0으로 바꾸고 집계, 기존 철회, 분석이 유지되는지 검사한다. 개인정보나 자료 이상이면 같은 도메인에서 RELEASE=withdraw-only로 전환해 분석·정적 데이터·관리자·신규 접수를 차단한다. 이때도 DB, 호출 제한과 정리 작업, 철회 페이지를 유지한다. 전체 차단이 꼭 필요한 경우에만 closed를 쓴다.
- 만료 응답은 집계에서 즉시 빠지며 매시 7분 정리한다. 최근 2시간 내 정리 성공 기록이 없으면 신규 수집과 관리자 통계를 정지한다. 정리 후 만료 건수와 철회 기록을 대조하고 접수 상태를 별도 확인한다.
- 이전에 확인된 같은 호스트의 공개용 버전만 복구한다. 첫 공개 전에는 철회 전용 상태를 유지한다. 비공개판으로 대체하지 않는다. 데이터 복원 시 격리된 복제본에서 철회·만료된 항목의 부활 여부를 먼저 확인한다. 배제할 근거가 부족하면 오래된 응답을 운영에 복구하지 않는다.
- 복구 전후 로그인 없이 분석, 관리자의 서명 검증, 비관리자 차단, 설문 1건 접수·집계·철회와 최종 0건을 전용 시험 DB에서 확인한다. 실제 응답은 삭제하지 않는다.

## 재현

[Q5.59](../q559/README.md)의 보호 입력 네 개와 최신 joint.json을 준비한다. O는 보호된 outputs 위치, T는 빈 임시 경로다. 공용 환경 변수에는 공개가 승인된 문의 주소만 넣는다. 예시 설정은 로컬 빌드의 기본 차단을 검사한다.

~~~sh
set -eu
unset NEXT_PUBLIC_NARU_PRIVATE NEXT_PUBLIC_NARU_EFFECTIVE_DATE NEXT_PUBLIC_NARU_TRANSFER_NOTICE
export NEXT_PUBLIC_NARU_GUEST=1 NEXT_PUBLIC_NARU_BETA=1 NEXT_TELEMETRY_DISABLED=1
export NEXT_PUBLIC_NARU_CONTACT="${PUBLIC_CONTACT:?}" NARU_Q569_INPUTS="$O"
export NARU_PEERS_FILE="$O/naru-q327/web-profiles.json" NARU_Q517_PEERS_FILE="$O/q517/profile.json"
export NARU_Q530_FILE="$O/q532/multiples.json" NARU_Q559_FILE="$O/q559/october.json"
(cd landing && npm ci && npm run build && npx tsc --noEmit && npx eslint app components lib)
node --test --test-isolation=none tools/q557/test.mjs tools/q565/private.test.mjs tools/q559/*.test.mjs tools/q566/*.test.mjs
node --test --test-concurrency=1 tests/*.test.cjs
python3 -B tools/q569/prepare.py "$T/candidate"
python3 -B tools/q569/verify.py "$T/candidate" "$T"
node tools/q569/rehearse.mjs "$T/candidate"
python3 -B tools/q569/load.py "$T/candidate" "$T"
NARU_BROWSER_RESULTS="$T/web" python3 -Bu tools/q557/browser.py
NARU_IPAD=1 NARU_BROWSER_RESULTS="$T/ipad" python3 -Bu tools/q557/browser.py
python3 -B tools/q559/pause.py
(cd "$T/candidate" && wrangler deploy --dry-run --config wrangler.example.json --outdir "$T/dry")
~~~

Node 24, Python 3, Playwright, Chromium, WebKit, PyMuPDF와 Wrangler가 필요하다. CHROMIUM_PATH와 NARU_JOINT는 미리 지정한다. 입력 대장은 q552/credits/questions.json.gz, q546/rights/rights.csv, q559/sources.csv, q559/rights.csv다. beta.mjs는 조립 시 worker.mjs 옆으로 복사하는 템플릿이다. 설치된 IBM Plex Sans KR의 [OFL](https://github.com/google/fonts/blob/main/ofl/ibmplexsanskr/OFL.txt)과 PDF 글꼴 고지를 함께 둔다. verify.py는 오프라인 예시만 검사한다. 독립적인 운영 설정 검토와 최종 공개 승인 절차는 별도다.

## Q5.70 · 자체 도메인 없이 시작하는 선택지

비회원 베타는 [workers.dev 기본 주소](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)를 사용할 수 있다. 아래 두 호스트는 예시다. 실제 주소 생성과 서비스 공개는 별도 승인 후 진행한다. 기존 비공개 Worker와 그 저장소를 공개로 전환하지 않는다. 기존 계정의 하위 도메인도 변경하지 않는다.

| 용도 | 대상 | 허용 범위 |
|---|---|---|
| 방문자 | naru.계정이름.workers.dev | HOST_ROLE=guest. 로그인 없이 분석·설문·기존 설문 철회. 관리자 화면과 API는 404 |
| 관리자 | naru-admin.계정이름.workers.dev | HOST_ROLE=admin. 이 Worker 전체를 Access의 소유자 이메일 정책으로 보호한다. 서명 확인 후 /admin/, /admin/summary.js, /api/admin/summary만 허용한다 |

두 Worker는 같은 전용 설문 D1과 같은 문항 버전을 사용한다. 기존 QA용 DB는 분리한다. PUBLIC_ORIGIN은 각각 자신의 정확한 HTTPS 원본으로 지정한다. 방문자 호스트에서 관리자 호스트로 요청을 보내지 않는다. 실제 배포 전 별도 확인한 구성에서만 workers_dev를 켠다. 다른 미리보기 주소는 끈다. 호스트 역할이 없으면 차단한다. 정적 파일과 정리 작업은 방문자 Worker에만 연결한다. 관리자 인증 설정과 설문 활성화 상태는 두 Worker에 일관되게 반영한다. 공용 클라이언트 번들에 인증 설정을 넣지 않는다. 별도 도메인을 사용하면 Q5.68의 같은 호스트 경로별 보호 방식을 쓸 수 있다.

- 무료 기준은 [Workers](https://developers.cloudflare.com/workers/platform/pricing/), [D1](https://developers.cloudflare.com/d1/platform/pricing/), [Access](https://www.cloudflare.com/plans/zero-trust-services/)에서 확인한다. 관리는 한 명만 인증한다. Worker 요청 일 10만 건은 계정 전체 기준이다. 이 구성은 정적 파일도 Worker를 먼저 거쳐 모든 요청을 예산에 포함한다. 계정 유료 전환이나 결제 등록은 수행하지 않는다.
- 무료 도메인을 바꾸면 별개 브라우저 저장소가 된다. 새 주소에서 기존 분석과 철회 키가 자동으로 보이지 않는다. 전환 전 안내와 기존 주소의 철회 전용 경로 유지를 계획한다. 철회 가능한 모든 응답이 만료되기 전에는 이전 주소를 해제하지 않는다.
- 공개 전에는 운영용 주소와 접근 정책을 별도로 대조하고 일반 방문자·소유자·권한 없는 계정을 실제 호스트에서 확인한다. 준비용 예시 파일은 차단 상태로 둔다. Q5.69의 자료 권리와 실제 처리방침 확인 사항은 유지한다.

설문 문구는 30일 보관과 분석 결과·메모가 전송되지 않는다는 두 문장으로 줄였다. 전송 항목·보관·철회 안내는 /privacy/#survey에서 확인한다. 답을 바꾸면 연령 확인 선택이 해제된다. 선택만 해도 전송되는 일이 없는지 검사한다. 서버가 받는 데이터 항목과 보관 조건은 기존과 같다.
