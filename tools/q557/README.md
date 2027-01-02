# 나루 Q5.53–Q5.57 비회원 베타 점검

이 브랜치는 로그인 없는 체험 환경과 관리자 설문을 로컬에서 재현한다. 자동 배포 작업은 없다. 공개 여부는 별도로 결정한다.

## 복원한 기준

- 로컬 Q5.52 커밋 `a74af34`에서 분기했다. Q5.57 `9afc92b`의 검색, 접근성, 안내 화면과 비회원 설문을 기능별로 옮겼다. Q5.52의 평가법 첫 안내, 리포트, 질문·보정치와 계산 코드를 유지한다. 테스트에 필요한 비공개 입력을 넣지 않는 기존 Q5.57 공개 코드용 검사와 CI는 옮기지 않았다.
- 실제 200개사 시험은 활성 실적 질문 838개, 비교기업 적용 180개사와 나머지 20개사 기준이다. 기준 답변에서 200개사 모두 가치 산출을 요구한다. 가상 과자 회사 전용 [Q5.52 연습과 모의 설문](../q552/README.md)은 독립적으로 유지한다. 두 설문은 문항과 동의 범위가 달라 합산하지 않는다.
- 비회원 모드는 로그인 없이 참여하는 기능이다. 이용 허가가 확인되지 않은 데이터가 들어 있는 빌드와 테스트 결과는 내부 검증용으로만 보관한다. 이 모드를 켜는 것만으로는 설문이 수집되지 않는다.

## 참여 흐름

1. 방문자는 가입 없이 제품명이나 회사 이름으로 검색하고 질문에 답한다. 회사별 현재 질문만 고른다. 산출 근거가 부족하면 실적까지만 설명한다.
2. 분석과 메모는 이 브라우저에 남는다. 어려웠던 질문 한 개 또는 ‘없었어요’를 고른 뒤 14세 이상 확인과 전송 동의를 한 경우에만 설문을 보낸다. 응답하지 않아도 PDF와 저장이 가능하다.
3. 서버 확인 전 브라우저에 철회용 임시 키를 기록한다. 접수가 불명확하면 같은 키로 재확인한다. 브라우저 저장소를 비우기 전에 내 분석 → 보낸 설문에서 철회한다. 실적 전망, 메모, 사용자 이메일을 설문 요청에 넣지 않는다.
4. 관리자만 같은 도메인의 /admin/ 에서 집계를 확인한다. 회사별 비율의 분모는 같은 문항 버전의 전체 응답 건수다. 어려운 질문이 없었다는 응답도 포함한다. 철회와 만료 건을 제외하고 이전 버전은 분리한다. 같은 사람의 반복 참여를 식별하지 않는다. 로그인 없는 설문으로 고유 사용자 수나 대표성을 추정할 수 없다.

## 재현

저장소 루트에서 Node 24, Python 3, Wrangler 4.177.0, Playwright 1.62.0 Chromium, PyMuPDF 1.26.6으로 확인했다. Wrangler를 PATH에 넣고 로컬에서만 실행한다. 시스템 Chromium을 사용할 때는 CHROMIUM_PATH를 실행 파일로 지정한다.

보호된 입력 세 파일의 **절대 경로**를 각각 NARU_PEERS_FILE(Q3.27), NARU_Q517_PEERS_FILE(Q5.17), NARU_Q530_FILE(Q5.32)에 지정한다. BASELINE은 통합 전 저장한 Q5.45 자동 계산 결과 디렉터리다. Q5.52의 엔진과 현행 문항으로 같은 결과가 나오는지 대조한다. 초대, 측정, 별도 설문 모드와 로고 키는 사용하지 않는다. 인증 정보와 실데이터, 빌드 결과는 저장소에 추가하지 않는다.

```sh
set -eu
export NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_NARU_GUEST=1
: "${BASELINE:?}" "${NARU_PEERS_FILE:?}" "${NARU_Q517_PEERS_FILE:?}" "${NARU_Q530_FILE:?}"
D="$(mktemp -d)"
mkdir "$D/pdf" "$D/run"
export NARU_BROWSER_RESULTS="$D/browser" NARU_JOINT="$BASELINE/joint.json"
node --test tests/*.test.cjs
(cd landing && npm ci && npm run build && npx --no-install tsc --noEmit && npx --no-install eslint app components lib)
node tools/q557/catalog.mjs
node --test --test-isolation=none tools/q550/worker.test.mjs tools/q557/test.mjs
Q4_PDF_DIR="$D/pdf" node scripts/naru-q49-check.cjs "$D/run" auto
python3 -B tools/q54/independent.py landing/public/engine "$D/run"
python3 -B tools/q557/browser.py
python3 -B tools/q557/compare.py "$D/run" "$BASELINE" "$D/pdf" --browser "$NARU_BROWSER_RESULTS"
node scripts/finote-qa-all.cjs
```

일반 빌드에서는 NEXT_PUBLIC_NARU_GUEST를 설정하지 않는다. 테스트용 Worker는 매번 루프백 주소에 임시 D1과 임의 관리자 키를 사용한다. 문항 허용 목록은 해당 빌드에서 생성한다. 결과 폴더는 빌드별로 새로 만든다. 동일 빌드에서 중단된 검증만 같은 결과 폴더로 재개한다. 비교 결과는 run/companies.csv와 run/comparison.json에서 확인한다.

- Q5.53은 검색 우선순위, 화면 대비, 초점, 터치 영역과 질문 순서 안내를 점검한다.
- Q5.54는 전송하지 않는 선택, 접수, 재전송, 철회와 보관함을 점검한다.
- Q5.55는 로컬 Worker와 D1에서 집계, 관리자 접근 차단, 만료와 정리 작업을 점검한다.
- Q5.56은 비회원 안내, 개인정보 흐름, 구버전 정적 파일 분리와 운영 중단 시 철회를 다룬다.
- Q5.57은 전체 문항 7개 상태, 기업별 평가법 16개, 복합 시나리오 4개, 보고서 생성과 브라우저 경로를 구분해 검사한다. 브라우저에서는 회사마다 한 가지 답변 조합을 사용한다. 화면 크기는 회사별로 나눠 배정한다. 200개사 모두 PDF를 내려받아 종목코드, 답변에 해당하는 가치, 모든 질문 본문을 대조하고 저장본을 다시 연다. 첫 10개사의 파일을 남긴다. 씨유테크의 배당 0원 시나리오는 실적만 보여주고, 웹·PDF·저장본에서 보류 사유가 같은지 별도로 검사한다. PDF 파일 서명과 생성 검사로 모든 페이지의 글자 배치나 실제 이용자 이해를 판정할 수 없다.

## 공개 전 운영 점검

1. 공개 가능한 회사와 문항, 배수, 그림과 글꼴, 공시·외부 통계, 데모와 공통 엔진에 포함된 자료까지 승인된 목록으로 대조한다. 별도 도메인을 사용해 기존 보관함을 격리한다. prepare.mjs는 새 임시 폴더에 현재 문항과 회사 워커만 복사한다. landing/out 전체를 공개하지 않는다. 번들 안에 포함된 데이터는 따로 검토한다.
2. 운영 주체, 권리 행사 연락처, 위탁·국외 처리 근거와 고지, 보관·파기 및 장애 복구 정책을 확정한다. 공개용 연락처만 NEXT_PUBLIC_NARU_CONTACT로 빌드한다. 안내 변경 시 notice와 revision을 함께 갱신한다. 현재 안내는 내부 시험용이다.
3. 별도 운영 설정에서 전용 D1 바인딩 DB, schema.sql, 시간별 정리 작업과 실패 경보를 준비한다. 로컬 예제의 DB ID와 LOCAL_ADMIN_KEY를 사용하지 않는다. 저장한 응답은 30일 뒤부터 집계에서 제외한다. 매시 7분 정리하고 두 시간 이상 정리 확인이 없으면 신규 접수와 집계를 멈춘다. 무료 D1 복구 이력은 최대 7일이다. 복구 시 철회 자료를 되살리지 않도록 새 DB로 격리 검토한다.
4. 공개 홈페이지와 설문에는 로그인 요구를 걸지 않는다. Cloudflare Access에서 /admin 및 하위 경로와 /api/admin 및 하위 경로만 동일한 애플리케이션과 허용 목록으로 보호한다. PUBLIC_ORIGIN은 HTTPS 출처, ACCESS_TEAM은 팀 이름, ACCESS_AUD는 앱 대상 값, ACCESS_EMAIL은 허용한 관리자다. 운영자 정보는 서버에만 둔다. Worker는 서명, 발급자, 대상, 시각과 관리자 메일을 확인한다. 실제 접근 거절과 인증 성공을 모두 검사한다.
5. workers.dev와 미리보기 URL은 끄고 run_worker_first를 유지한다. 관리자, API 및 중단 화면의 캐싱과 요청 본문 로그를 끈다. 관리자가 아닌 기기에서 관리자 화면·스크립트·요약 API가 차단되는지 확인한다. 서버 상태를 검증하기 전까지 RELEASE를 reviewed로 설정하지 않는다. 실제 운영 변경은 별도 승인 후에 한다.
6. 설문을 받으려면 SURVEY_ENABLED가 1이어야 한다. 신규 접수는 전체 분당 30건, UTC 하루 500건으로 제한한다. 이 제한만으로 봇이나 API 비용을 막을 수 없다. 외부 공개 전 원격 요청 제한과 사용량 경보를 점검한다. SURVEY_ENABLED를 끄면 신규 전송을 막고 기존 철회를 유지한다. RELEASE를 withdraw-only로 두면 분석은 닫고 같은 출처에서 철회만 지원한다. 마지막 접수 후 30일과 정리 확인까지 철회 경로를 유지한다.
7. 무료 한도는 Workers 하루 10만 요청, 요청당 CPU 10ms, D1 하루 500만 행 읽기 및 10만 행 쓰기 기준이다. 모든 정적 요청이 Worker를 먼저 거친다. 사용자 수와 요청 수는 다르다. 요금제 한도, 도메인 비용, 실제 원격 CPU, 저장소, Access 정책은 공개 전 다시 확인한다. 한도 초과 시 자동 유료 전환을 전제로 운영하지 않는다.

[Workers 요금](https://developers.cloudflare.com/workers/platform/pricing/) · [정적 파일 처리 순서](https://developers.cloudflare.com/workers/static-assets/binding/) · [D1 요금](https://developers.cloudflare.com/d1/platform/pricing/) · [D1 복구](https://developers.cloudflare.com/d1/reference/time-travel/)
