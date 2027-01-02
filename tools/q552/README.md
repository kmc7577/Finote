# 나루 Q5.47–52 · 공개 전 확인서

기준은 Q5.46 로컬 커밋 25eae00이다. 검토 범위는 근거 대체 연구, 출처 확인, 가상 회사를 이용한 체험과 설문 운영 예행연습이다. 기존 기업 분석 앱, 사용자 저장본과 금융 계산값은 그대로 유지한다. 실제 수집, 계정 설정 변경, 병합, 배포를 하지 않는다.

## 무엇을 열면 될까

| 결과 | 용도 | 공개 여부 |
| --- | --- | --- |
| Q5.47 [근거와 보류 이유](../q547/README.md) 및 비교표 | 16개사 26문항을 상승·하락 방향별로 따로 검토하고 20개 후보 방향을 기존 엔진에서 가상 적용 | 내부 검토 |
| Q5.48 [출처 카드](../q548/README.md) | 200개사에서 회사와 문항을 찾고 두 방향의 출처·계열·적용 한계를 확인 | 내부 검토 |
| Q5.49 정적 연습 | 가상의 과자 회사로 판매량과 한 봉지 가격을 전망하고 한 주의 가치까지 확인 | 검토 초안 · 전송과 저장 없음 |
| Q5.50–51 [설문과 관리자](../q550/BACKEND.md) | 동의한 모의 응답을 같은 기기에서 수정하고 삭제 키로 철회하거나 관리자 집계 확인 | 루프백 시험 전용 |
| Q5.52 검증 자료 | 후보 변화 폭 대조, 기존 분석 회귀, 정적 연습·설문·관리자 통합 시험 | 내부 자료 |

### 데이터와 판단

1. 기업별 공시·공식 통계에서 확인한 사실과 나루의 해석을 분리한다. 과거 가격·판매량과 대리 지표의 범위를 구분한다. 원문 보고서 또는 투자 의견을 복제하지 않는다. 링크를 표시했다고 재사용 권한이 생기지 않는다. 통계 작성 기관, 이용 조건, 조회일 미확정, 시세 가공물에 대한 금융위 등 권리자 답변은 실기업 공개 전 별도 해소한다.
2. 보정치 후보는 다른 응답을 기준 상태에 둔 채 한 방향에서 ‘조금’과 ‘많이’만 바꾼다. 적용 전후의 매출, 영업·세전·순·지배·보통주 이익과 EPS·BPS, 예상 한 주 가치를 확인하고 원래 입력으로 복원한다. JS 실행과 별도 Python 검산을 대조한다. 과거와의 일치나 예측력을 입증하는 검사는 아니다. 예를 들어 삼성전자 생산은 판매와 재고가 구분되지 않는다. LG유플러스 가입 가구는 관측이 적고 두 선택 폭이 가깝다. 한전의 요금 변화는 규제와 원가도 함께 봐야 한다.
3. 초보자 검토에서 결과 숫자만으로는 판매량과 가격의 역할을 알기 어려웠다. 결과는 짧게, 산식은 펼칠 수 있게 바꾸고 한 답만 작년으로 되돌린 차이를 추가했다. 전문가 검토에서는 두 효과를 더할 때 가격과 판매량의 교차 효과가 두 번 잡힘을 설명했다. 가상 예시에서 1,100만 봉지 × 1,050원은 매출 115.5억 원이다. 순이익률 10%, 보통주 100만 주라면 주당 이익 1,155원이고 연습용 15배를 곱하면 17,325원이다. 판매량만 되돌리면 15,750원, 가격만 되돌리면 16,500원이다. 차이를 더하면 기준 15,000원에서의 실제 변화보다 75원이 커진다. 모름과 건너뛰기는 별도로 표시하고 기준값을 쓴다. 실제 사용자 이해도는 미검증이다.

## 로컬 재현

Python 3.11+, Node 24, Playwright, Chromium 및 로컬 Wrangler 4가 필요하다. 출력은 저장소 밖의 새 경로에 둔다. 시세, 기업 자료와 인증 자료를 정적 폴더에 넣지 않는다. 아래의 D는 새 출력 폴더, CONTACT는 외부의 한 줄짜리 문의 메일 파일, CLI는 설치된 Wrangler의 bin/wrangler.js 경로, SOURCE는 내부 산출물 루트다. read-only 검토에는 Cloudflare 인증이 필요 없다.

```sh
python -B tools/q547/check.py "$SOURCE"
python -B tools/q548/verify.py "$SOURCE" --out "$SOURCE/q552/credits" --candidates "$SOURCE/q552/evidence/candidates.json" --browser
node tools/q552/experiment.cjs "$SOURCE/q552/evidence/candidates.json" "$D/moves.json"
python -B tools/q552/check_rates.py "$SOURCE/q552/evidence/candidates.json" "$D/moves.json"
python -B tools/q546/test_package.py
python -B tools/q552/test_build.py
node --test --test-isolation=none tools/q550/worker.test.mjs
python -B tools/q552/build.py build "$D/static" --contact-file "$CONTACT"
python -B tools/q546/browser.py "$D/static/assets" "$D/static-checks" "$CONTACT"
python -B tools/q552/build.py build "$D/lab" --contact-file "$CONTACT" --lab
python -B tools/q552/rehearse.py "$CLI" "$D/lab" "$D/lab-checks" --contact-file "$CONTACT"
node --test tests/*.test.cjs
node scripts/finote-qa-all.cjs
```

정적 연습만 보려면 압축을 푼 위치에서 `python -m http.server 8765 --bind 127.0.0.1`을 사용한다. 이 간단한 서버는 보안 헤더를 적용하지 않는다. 헤더까지 포함한 확인은 browser.py를 사용한다. 두 종류의 묶음을 덮어쓰거나 합치지 않는다. 특히 lab/assets를 따로 정적 호스팅하면 관리자 경로 보호가 사라진다. 시험 구성은 외부 호스트의 수합을 금지하고 원격 D1을 지정하지 않는다.

## 운영자가 확인할 것

- 연습에 답하면 마지막에 어려웠던 질문 하나만 고른다. 초대받은 실제 사용자를 받는 단계는 아니다. 동의 후 전송하기 전까지 실제 전망과 선택을 전송하지 않는다. 연습의 판매량·가격 답은 동의해도 전송하지 않는다. 기기 기록은 전송 이력이다. 다른 기기의 철회가 이 기기의 과거 기록에 자동 반영되지는 않는다.
- 운영 전용 호스트가 생기면 같은 Access 정책으로 보호한 /admin/과 /api/admin/summary에서 확인하도록 설계했다. 현재 공개 관리자 URL은 없다. 계정별 MFA와 이메일 허용, 세션 회수, 로그 접근 제한, 인증서 갱신, 만료 시 집계 가리기를 실환경에서 재검증한다. 인증 실패와 응답 0건은 별개다. 집계의 분모는 유효한 응답 건수다.
- 모의 수합은 동의 문안별로 구분하고 30일 뒤에는 집계하지 않는다. 정리 실행 간격은 한 시간이다. 정리 기록이 2시간 넘게 갱신되지 않으면 새 접수·집계를 중단한다. 운영 중단 시에도 철회·만료 처리를 유지하고 데이터 복구 전에 철회 이력을 재적용해야 한다. 삭제 표식·복구본 파기, 접속 기록, 운영자 연락처, 위탁·국외 이전, 연령과 동의, 문의 처리 기간을 확정해 초안을 다시 검토한다.
- 실제 서비스가 승인된 뒤에만 D1 생성·쓰기, Worker 배포, Access 정책 관리 등 필요한 권한을 해당 리소스에 한정한다. 도메인과 인증 방법에 따라 필요한 권한이 달라진다. 현재 검증에는 추가 권한을 사용하지 않는다. 운영용 비밀값을 채팅, URL, 저장소, 화면 캡처에 남기지 않는다.

### 무료 한도와 공개 전 점검

공식 문서 확인 시점의 Workers Free는 일 10만 요청과 요청당 CPU 10ms, D1 Free는 일 500만 행 읽기·10만 행 쓰기와 계정당 5GB다. 요청 수와 읽고 쓰는 행 수는 다르다. 이 구성은 관리자 우회를 막기 위해 정적 파일도 Worker를 먼저 통과시켜 요청 수에 포함된다. 시험 한도는 접수와 철회를 각각 분당 30회·UTC 하루 500회로 두었다. 외부 트래픽과 인덱스 쓰기, 정리 작업 및 조회 비용을 포함한 무상 운영 보장은 없다. 무료 D1의 시점 복구 기간 7일과 철회 후 파기 정책을 함께 확인한다. 실계정 사용량·부하·요금·계약은 별도 검증한다.

- [Workers 요금](https://developers.cloudflare.com/workers/platform/pricing/)
- [정적 요청 순서](https://developers.cloudflare.com/workers/static-assets/binding/)
- [D1 요금](https://developers.cloudflare.com/d1/platform/pricing/)
- [D1 제한](https://developers.cloudflare.com/d1/platform/limits/)
- [Access JWT 검증](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)
