# 나루 Q5.59 • 공통 월말과 설문 중단 훈련

Q5.58의 계산과 브라우저 점검을 이어간다. 금융 데이터 공개나 운영 배포를 승인하지 않는다. 빌드에서 NARU_Q559_FILE을 생략하면 이전 한독 자료를 사용한다. Q5.59 검증에는 보호된 입력이 필요하다. 새 자료를 쓸 때는 이전 버전과 다른 식별자를 쓰며 보관된 분석을 수정하지 않는다. 게스트 정적 파일에는 최신 버전만 포함한다.

## 한독의 비교기업 JW중외제약

- [8월 10일 전환 공시](https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260810800584)에서 우선주 1,063,535주 소멸, 보통주 1,295,604주 발행, 9월 10일 효력 발생과 10월 23일 상장 예정일을 확인한다. [본문](https://dart.fss.or.kr/report/viewer.do?rcpNo=20260810800584&dcmNo=11516820&eleId=0&offset=0&length=0&dtd=HTML)은 jwconvert.html로 보관한다.
- [반기보고서](https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20260814004216)의 연결 지배지분, 자본금, 발행주식 및 자기주식을 대조한다. [주식의 총수 등](https://dart.fss.or.kr/report/viewer.do?rcpNo=20260814004216&dcmNo=11540249&eleId=7&offset=37984&length=72780&dtd=dart4.xsd)은 jw.html로 보관한다.
- 9월은 전환 효력과 상장 수량이 맞지 않아 제외한다. 10월 22일과 23일의 상장 주식 수 차이가 발행량과 일치한다. 10월 30일 계산에는 당시 공개된 반기 지배지분을 사용한다. 현금 유입이 없는 전환으로 지배지분 총액이 변하지 않으며, 잔여 우선주 544,170주와 보통주에 장부상 순자산을 주당 동일하게 배분한다고 가정한다. 우선주 시장가치에 대한 판단은 포함하지 않는다. [3분기보고서](https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20261116001446)는 사후 대조 및 11월에만 사용한다.
- 10월 PBR은 종가를 주당순자산으로 나눈 값이다. 독립적으로 시가총액에서 자기주식 가액을 차감한 뒤 보통주 귀속 순자산으로 나눈 결과와 비교한다. 회사별 두 달의 중앙값은 두 값의 산술평균과 같다. 기본은 자체 40%, 세 비교기업 각 20%다. 한 곳을 선택하면 30%, 나머지 각 15%다. 2개월만 사용했다는 점을 명시한다.
- 시세, 원자료, 가공 배수 파일은 내부 자료로 관리한다. 입력의 날짜, 회사, 이전 배수, 공시 목록과 검토한 파일의 해시가 일치해야 반영한다. 새 기간의 적용은 별도 검토가 필요하다.

## 재현

루트에서 [Q5.57 준비](../q557/README.md)와 [Q5.58 검증](../q558/README.md)의 보호된 파일과 의존성을 사용한다. O는 원자료 outputs, T는 새 작업 폴더, R은 검사 결과 폴더다. T에는 위 공시 두 건과 ECOS 181Y002의 국문 및 영문 StatisticTableList 응답 kr.json, en.json을 둔다. 모든 경로는 절대 경로다.

~~~sh
set -eu
mkdir -p "$R" "$T/auto" "$T/pdf"
python3 -B tools/q559/recover.py "$O" "$T" "$T"
export NEXT_PUBLIC_NARU_GUEST=1 NARU_Q559_FILE="$T/october.json"
export NARU_PEERS_FILE="$O/naru-q327/web-profiles.json" NARU_Q517_PEERS_FILE="$O/q517/profile.json" NARU_Q530_FILE="$O/q532/multiples.json"
(cd landing && npm run build && npx tsc --noEmit && npx eslint .)
node --test --test-isolation=none tests/*.test.cjs
node --test --test-isolation=none tools/q550/worker.test.mjs tools/q557/retention.test.mjs tools/q558/scope.test.cjs tools/q559/*.test.mjs
node scripts/finote-qa-all.cjs
Q4_PDF_DIR="$T/pdf" node scripts/naru-q49-check.cjs "$T/auto" auto
python3 -B tools/q54/independent.py landing/public/engine "$T/auto"
python3 -B tools/q557/compare.py "$T/auto" "$O/q545/auto" "$T/pdf" --october "$T/october.json"
python3 -B tools/q558/peer_check.py "$O" landing/public/engine "$R" "$T/october.json"
node tools/q557/prepare.mjs "$T/pack"
python3 -B tools/q559/reconcile.py "$O" "$T" "$R"
export NARU_JOINT="$T/auto/joint.json" NARU_FOCUS=1
NARU_IPAD=1 NARU_BROWSER_RESULTS="$T/webkit" python3 -B tools/q557/browser.py
NARU_IPAD=0 NARU_BROWSER_RESULTS="$T/chromium" python3 -B tools/q557/browser.py
python3 -B tools/q559/regression.py "$T" "$T/auto" "$R"
python3 -B tools/q559/pause.py
~~~

## 설문

수합을 중단해도 같은 출처에서 기존 접수 내역을 철회할 수 있게 한다. 깨진 접수 기록 하나로 다른 삭제가 막히지 않는다. 서버가 삭제를 확인한 기록만 기기에서 지운다. 메모는 건드리지 않는다. 접수 키를 복구할 수 없으면 해당 건은 삭제 완료로 표시하지 않는다. 로컬 검사는 별도 D1에 가상 응답과 만료 기록을 넣고 예약 작업을 수동 호출한다. 실제 원격 트리거 작동은 확인하지 않았다.

외부 검토 시 [ECOS](https://ecos.bok.or.kr/mobile/index.html)의 작성기관 및 표기 조건을 구분한다. Cloudflare의 [Access 검증](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/), [D1 복구 보존](https://developers.cloudflare.com/d1/platform/limits/), [Workers 무료 한도](https://developers.cloudflare.com/workers/platform/limits/)도 운영 설정과 별도로 대조해야 한다. 운영 DB에서 응답을 삭제해도 복구용 이력에 남는 기간이 있다. 무료 플랜의 D1 복구 범위는 7일이므로 복원 시 만료와 철회 내역을 먼저 재대조한다.
