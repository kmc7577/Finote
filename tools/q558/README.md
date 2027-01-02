# Q5.58 · 실제 적용 범위와 설문 접수 확인

Q5.57 통합본 9971f7d 위에 적용한다. 이 작업은 내부 검증용이며 외부 공개를 승인하거나 배포 설정을 바꾸지 않는다.

## 사용자가 보는 변화

- 짧은 분석 41곳은 전체 판매량과 그 구성 요인을 중복 적용하지 않는다. 분석 시작과 PDF에서 어떤 제품을 대표로 보고 어디까지 답을 적용하는지 같은 문장으로 설명한다. 입력 버전이 달라지면 검토한 설명이 자동으로 따라붙지 않는다.
- 여러 회사의 자료가 함께 있는 월말이 1~5개라면 비교 화면과 PDF에 연월을 표시한다. 두 달일 때 중앙값은 두 관측값의 평균이다. 비교기업을 고르지 않아도 자체 40%, 비교기업 합계 60%를 적용하는 경우 비교기업끼리만 균등하게 나눈다.
- WebKit에서 설문 요청의 Origin이 null이 되던 문제를 해결했다. 동일 출처 전용, 쿠키 생략, 리디렉션 거부와 서버의 출처 검사를 유지한다. 본문에는 분석 경로, 메모, 답변 내역을 싣지 않는다. 동의한 어려운 문항 ID 등 접수에 필요한 정보만 전송한다. 관리자 경로와 통계 API에는 별도 인증이 필요하다.
- 사이트 자체의 계산 엔진과 기존 분석 기록은 변경하지 않는다. 선택지, 보정치, 배수와 질문 수는 그대로다.

## 재현

[기존 준비 과정](../q557/README.md)에 따라 보호된 입력과 로컬 의존성을 준비하고 같은 게스트 빌드에서 실행한다. 모든 명령은 저장소 루트 기준이다. WORKSPACE는 보호된 원본 작업공간이고 D는 이번 실행 전용 디렉터리다. 파일을 올리거나 실서비스로 트래픽을 보내지 않는다.

```sh
set -eu
export NEXT_PUBLIC_NARU_GUEST=1
OUT="$D/review"
mkdir "$OUT" "$D/months"
node --test --test-isolation=none tools/q550/worker.test.mjs tools/q557/test.mjs tools/q558/scope.test.cjs
python3 -B tools/q530/recover.py "$WORKSPACE/outputs" "$D/months" landing/public/engine
python3 -B tools/q558/peer_check.py "$WORKSPACE/outputs" landing/public/engine "$OUT"
python3 -B tools/q558/months.py "$D/months/months.csv" "$OUT"
python3 -B tools/q558/coverage.py "$WORKSPACE" "$OUT" "$D/pdf" "$D/filings"
node tools/q557/prepare.mjs "$D/pack"
python3 -B tools/q558/rights.py "$WORKSPACE/outputs/q552/credits/questions.json.gz" "$D/pack" "$OUT"
NARU_IPAD=1 NARU_BROWSER_RESULTS="$D/webkit" python3 -B tools/q557/browser.py
```

WebKit 검사는 Playwright WebKit을 설치한 뒤 수행한다. Chromium은 기본 경로다. 각 브라우저의 결과 폴더를 분리한다. 서명 검사는 임시 키로 생성한 테스트용 토큰과 로컬 공개키 응답을 사용한다. 실제 Cloudflare 계정, 발급 정책, 배포 환경의 DB와 예약 실행은 확인하지 않는다.

## 자료 및 해석

- [일진파워 2026년 3분기보고서](https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20261112000046)의 Ⅲ.8, Ⅺ 두 부분을 각각 il99.html, il120.html로 D/filings에 준비한다. 공개 문서 번호 11650412의 위치와 해시는 contract.json에 남긴다. [계약 대응 근거](../q537/special.md)를 참조한다. 개별 기준 두 행은 단위를 원으로 환산하고 각 행의 잔액에만 기간을 적용한다. Ⅺ의 계약 총액 차이는 미해소다. 다른 표를 더하거나 대금 수령을 진행 매출로 보지 않는다.
- amount.csv의 행과 열은 공백을 정리한 내부 비교용 0번부터의 위치다. 직접 숫자 대조는 기존 공시 근거 열과 함께 해석한다. 검색된 동일 금액의 첫 위치가 표의 유일한 근거임을 보증하지 않는다. focus.csv의 비율은 계산 대상 금액 합계를 계산 기준 매출로 나눴다. 대표 제품이 실제로 그 비율만큼 팔렸다는 의미가 아니다.
- months.csv는 종전 제외 사유를 보존한다. causes.csv에서 셀로맥스사이언스는 2026년 6월 전을 먼저 제외한다. 단독사유월수는 그 월말의 기록상 유일한 장애물이며 새로 쓸 수 있는 월수로 확정할 수 없다.
- peer.csv는 기본 배수에 대한 상대 변화율이다. alternatives.csv는 한 회사를 제외한 상태에서 원래 기간과 새 공통 기간을 차례로 계산한다. 기간 차이 추가효과는 원래 기준 대비 퍼센트포인트다. 진단용이며 비교기업을 교체하지 않는다.
- rights.csv와 tables.csv는 기존 입력과 출처 카드의 일치 여부만 검사한다. 한 방향에 표가 여러 개 들어갈 수 있다. 조회일이 비어 있는 곳에 재검토 날짜를 넣지 않는다. 금융위 문의, 제3자 권리, 처리 주체와 실제 서비스의 고지·파기 조건은 공개 전에 별도로 확인해야 한다.
