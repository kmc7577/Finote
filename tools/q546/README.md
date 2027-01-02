# Q5.46 · 무료 공개 베타를 위한 파일 분리

2026-12-28 · 이전 코드 5115909 · 로컬 검토 단계

**공개용 파일을 만드는 과정과 실제 배포를 분리한다.** 이 도구에는 네트워크 업로드, 계정 생성, 결제, 설문 전송 경로가 없다. GitHub 연동 배포를 켜지 않는다. 기존 Next 앱과 사용자 저장본을 유지한다. 실기업 버전의 파일을 호스팅에 올리지 않는다.

## 두 가지 운영 범위

- 공개 체험 후보는 별도의 가상 회사 두 질문이다. 연 1,000만 봉지, 한 봉지 1,000원, 매출 100억 원, 순이익률 10%, 보통주 100만 주, 연간 순이익 기준 PER 15배로 연습한다. 기존 첫 화면의 예시는 판매량·가격 선택 폭에 외부 통계를 쓰므로 파일을 복사하지 않았다. 여기서는 100만 봉지와 50원씩 바꿔 곱셈을 익히도록 만든 예시다. 실제 기업 질문의 산정 방식과 분리한다. 국내 기관·기업·증권사·로고 서비스, 외부 라이브러리와 통계 자료가 들어가지 않는다. 나루의 돛단배 벡터는 기존 Mark.tsx에서 경로만 읽는다.
- 실제 회사의 조회·계산·저장·PDF와 동의 설문, 관리자 통계는 내부 전용이다. 기존 결과와 철회 수단을 보존한다. 과거 카탈로그는 unavailable.json에 명시한 코드와 버전의 조합만 제외한다. 그 외 누락은 검사 오류다. 이전 응답 철회는 문항 원본이 없어도 처리한다. 명시적인 추가 승인 전에는 이 버전의 빌드 폴더, DB, 관리자 파일, 리서치 목록과 내부 검토 자료를 업로드하지 않는다.

## 재현

저장소 루트에서 Python 3.11 이상을 쓴다. REVIEW는 저장소 밖의 아직 없는 검토 폴더다. CHECKS도 검토 폴더 밖에 둔다. browser.py는 Playwright와 Chromium을 사용하고 내부 루프백에서만 검사한다. 브라우저에서 읽는 파일은 검증한 바이트와 같다.

```sh
python -B tools/q546/package.py review "$REVIEW"
python -B tools/q546/package.py verify "$REVIEW"
python -B tools/q546/test_package.py
python -B tools/q546/browser.py "$REVIEW" "$CHECKS"
NARU_TEST_BUILD="$PRIVATE_BUILD" python -B tools/q519/test_survey.py
```

PRIVATE_BUILD는 현재 active-catalog.json과 동일한 내부 빌드다. Q5.43 시절 landing/out에 현재 목록을 섞지 않는다. 허용 목록에 따라 기존 엔진은 한 파일도 가져오지 않는다. 검토 폴더의 정확한 8개 파일만 허용한다. 404.html로 SPA 자동 대체를 끄고 _headers에서 외부 연결과 폼 전송, 삽입을 금지한다. noindex는 접근 제어 기능이 없다. 파일 추가·누락·변조·링크와 개인정보 문안 누락을 문제가 있는 것으로 처리한다. 정적 검사는 공급자의 헤더 처리와 실제 네트워크 검사를 대신할 수 없다.

## 실제 회사 내부 원장 재검사

LEDGER는 Q545-838.csv다. RUN에는 검토 결과물의 ecos/tables.csv, rights/rights.csv 및 rights/directions.csv를 둔다. audit 폴더와 decisions.csv가 아직 없는 새 위치를 사용한다. 최신 엔진과 입력 파일이 바뀌면 출처와 권리를 먼저 재검토한다. 이전 원장의 코드·문항 ID가 같아도 통계 변경을 자동 승인하지 않는다.

```sh
python -B tools/q546/inventory.py "$LEDGER" "$RUN/ecos/tables.csv" "$REVIEW" "$RUN/audit"
python -B tools/q546/reconcile.py "$LEDGER" "$RUN" "$RUN/decisions.csv"
```

출력에는 내부 파일 해시와 출처, 회사별 보류 사유, 질문별 상승·하락 표기 초안이 있다. 주가·매출 원표는 없다. 파일 경로와 목록도 검토용이므로 공개 폴더에서 제외한다. 200개사 웹은 별도 공개 검토 후 시세 가공값·JSON과 공통 코드의 허용 범위, 출처 병기, 통계 판본, 실제 PDF를 다시 점검한다.

## 운영자 확인 뒤의 오프라인 후보 제작

notice.md의 모든 항목을 실제 계약·운영 환경에 맞춰 검토한다. 중괄호 없이 대문자 이름을 키로 하는 JSON을 저장소 밖에 보관한다. 검토 문구 자동 통과를 금지한다. 최종 연락처·시행일 등 입력 여부를 검사할 수 있어도 실제 적법성이나 유효성을 코드가 입증하지는 못한다. 후보 명령은 외부로 전송하지 않으며 입력 파일과 코드에서 계산한 검토 지문이 없으면 중단한다. 지문은 파일 일치 확인 수단이다. 운영자 승인과 배포 권한은 별개다.

```sh
python -B tools/q546/package.py candidate "$NEW" --policy "$POLICY" --reviewed-sha256 "$REVIEWED"
python -B tools/q546/package.py check-candidate "$NEW" --policy "$POLICY" --reviewed-sha256 "$REVIEWED"
```

후보 발행 전 처리방침, 대표 연락처, 약관, 도메인, 접속 로그와 국외이전, CSP, 쿠키, 색인, 모바일 동선을 다시 확인한다. 현재 배포 명령과 클라우드 인증 설정은 없다.
