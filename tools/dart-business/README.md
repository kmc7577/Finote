# Finote DART 사업보고서 수집·분류 도구

Finote 간단모드 질문을 설계하기 전에, 각 회사가 **무엇을 팔아 얼마를 버는지**를 사업보고서 원문에서 꺼내 검토하기 위한 연구용 도구다.
Finote 화면·가치평가 계산은 바꾸지 않는다. 배포 대상(`dist/`)에 들어가지 않는다.

- 공식 OpenDART API만 쓴다. 유료 AI, 외부 AI 전송, 커뮤니티 수집은 없다.
- Python 3.10 이상 표준 라이브러리만 쓴다(설치할 패키지 없음).
- 원본 ZIP은 `.cache/`에 한 번만 받고 다시 받지 않는다. `.cache/`는 Git에 올리지 않는다.
- 공시 숫자(공시 확인), 그 숫자로 계산한 값(공시 기반 계산), 규칙이 붙인 이름(규칙 기반 추론)을 구분해 저장한다. 근거가 없으면 빈칸이나 `미확인`으로 남기고 0으로 채우지 않는다.

검증 결과와 2,446개사 확장 판단은 [REPORT.md](REPORT.md)에 있다.

## 왜 기존 수집기와 따로 두었나

| 검토 항목 | 기존 Finote | 이 도구 |
| --- | --- | --- |
| 기준 목록 | `dist/data/dart-archive.js` (2,446개사, 2025 사업보고서 접수번호 `rcept`, 매출·영업이익·순이익) | 같은 파일을 그대로 읽는다. 접수번호를 새로 고르지 않고 Finote와 같은 보고서를 연다. |
| API 키 | `scripts/collect-debt.cjs`가 환경변수 `DART_API_KEY`, `DART_CACHE_DIR`, `DART_CORPCODE_FILE`을 쓰고 오류 문구에서 키를 가린다. | 같은 변수 이름과 가림 방식을 쓴다. 키는 코드·로그·결과 파일에 남지 않는다. |
| 받는 자료 | 재무제표 숫자(JSON API) | 사업보고서 원문(`document.xml` ZIP). 본문 표·문장 파싱이 필요해 별도 파서를 둔다. |
| 언어·배포 | Node, 브라우저 앱과 함께 배포 | Python 표준 라이브러리, 배포 안 함. 원문 파싱과 표 검증을 단위 테스트로 고정하기 쉽다. |

기존 수집기에 붙이면 앱 데이터 생성 경로와 원문 연구 경로가 섞이고, 화면용 데이터 파일이 커질 위험이 있어 분리했다. 결과는 CSV/JSON으로 내보내 Google Sheets 등으로 옮기기 쉽게 했다(시트 동기화는 후속 작업).

## 파일

| 파일 | 역할 |
| --- | --- |
| `collect.py` | 계획 작성, OpenDART 호출(캐시·재시도·속도 제한), 정정공시 확인, 회사별 결과 JSON과 요약 CSV 생성 |
| `dartdoc.py` | 공시 XML 해석: 인코딩, 표지(보고서 종류·사업연도·기수), `II. 사업의 내용` 하위 항목, 병합 셀을 펼친 표, 단위·숫자 |
| `business.py` | 표 종류 판별(제품·부문·지역·거래처·가격·생산능력 등), 매출 구성 추출과 합계 검산, 제품·서비스 후보, 임대 자산 표, 근거 문장 |
| `finote_classify.py` | 결과 JSON → 8개 차원 분류 후보(산업, 고객, 수익 방식, 수요, 경쟁, 비용·자산, 외부 환경, 성장 단계) |
| `rules.json` | 사업 단서 규칙 v1.2(61개). 시트 원본 56개를 파일럿(v1.1)과 27개사 표본(v1.2) 원문 대조로 고친 판. 고친 규칙마다 `why`, `changed_in`이 있다. |
| `rules_v1.json` | Google Sheets ‘분류 규칙’ 원본 56개(비교용) |
| `tests/` | 가상 공시로 만든 단위 테스트, 캐시가 있을 때만 도는 6개사 회귀 테스트 |
| `pilot/` | 6개사 파일럿 결과(아래 출력 구조) |
| `holdout/` | 파일럿에 쓰지 않은 27개사 표본 결과. 같은 구성 + 첫 수집 실측과 원문 대조 판정 |
| `plan_pilot/plan.csv` | 6개사 수집 계획 |

## 실행

```bash
cd tools/dart-business

# 1) 테스트 (네트워크 없음)
python3 -m unittest -v

# 2) 계획만 만들기 (네트워크 없음)
python3 collect.py --plan                                  # → plan_pilot/plan.csv
python3 collect.py --codes all --plan --out plan_all       # → plan_all/plan.csv (2,446개사, Git 제외)

# 3) 키 확인 — 값은 출력하지 않는다
test -n "$DART_API_KEY" && echo "DART_API_KEY 설정됨" || echo "DART_API_KEY 없음"

# 4) 파일럿 6개사 수집 → 분류 후보
python3 collect.py --codes pilot --out pilot
python3 finote_classify.py --in pilot

# 5) 이미 받은 원본만으로 다시 계산(규칙·파서를 고친 뒤)
python3 collect.py --codes pilot --out pilot --offline
```

주요 옵션

| 옵션 | 뜻 |
| --- | --- |
| `--codes pilot \| all \| 005930,000660` | 대상. `pilot`은 삼성전자·현대자동차·NAVER·카카오뱅크·동화약품·롯데리츠 |
| `--limit N --offset M` | 앞에서 M개를 건너뛰고 N개만. 같은 `--out`에 여러 번 나눠 돌리면 `status.csv`와 요약 CSV가 누적된다. |
| `--sleep 1.0` | API 호출 사이 최소 간격(초) |
| `--offline` | 네트워크를 쓰지 않고 캐시만 사용 |
| `--no-amend-check` | 정정공시 확인(`list.json`) 생략 |
| `--cache DIR` | 원본 캐시 위치(기본 `.cache`, 환경변수 `DART_CACHE_DIR`) |

`DART_CORPCODE_FILE`에 이미 받은 `corpCode.zip` 경로를 주면 고유번호 파일을 다시 받지 않는다.

**전체 2,446개사 일괄 수집은 아직 하지 않는다.** 확장 전 확인 사항은 REPORT.md ⑤를 본다.

## 처리 순서와 보고서 선택

1. Finote 목록의 접수번호(`rcept`)로 시작한다.
2. `corpCode.xml`로 종목코드 → 고유번호를 찾고, `list.json`(정기공시)에서 같은 사업연도 표기 `(2025.12)`의 사업보고서 중 가장 늦은 접수번호를 고른다. 첨부 서류만 고친 `[첨부정정]`·`[첨부추가]`는 본문 파일이 없어(014) 고르지 않고, 고른 정정본에 본문이 없으면 Finote 접수번호로 다시 받는다. 정정본이 있으면 정정본을 쓰고, Finote 재무수치는 원래 접수번호 기준이라는 사실을 `meta.selection`에 남긴다. 다음 사업연도 보고서나 분기·반기보고서로 넘어가지 않는다.
3. `document.xml` ZIP을 받는다. 오류 응답(XML `status`)은 캐시하지 않고 `수집 실패(api-코드)`로 남긴다.
4. 표지(정정 보고서는 `<CORRECTION>` 뒤의 COVER 블록, ‘2025.01.01’ 형식 날짜 포함)에서 보고서 종류, 사업연도 시작·끝, 기간(개월)을 읽고 다음이 다르면 `report_check`에 적는다: 사업보고서가 아님, 12개월이 아님(예: 6개월 결산 리츠), 종료 연도가 Finote 기준 연도와 다름.
5. `II. 사업의 내용`과 하위 항목을 나누고, 표마다 단위·주석·제목을 붙인다.
6. 매출 구성 표에서 당기 열을 골라 항목·합계·조정 행을 구분하고 합계를 검산한 뒤 Finote 매출과 대조한다. 지주회사처럼 부문 매출이 ‘기타 참고사항’에 있으면 제목이 매출 표임을 밝힌 표만 읽는다. 병합 셀 금액이 하위 행마다 복사된 경우는 한 번만 셌을 때 합계와 맞을 때만 한 행으로 합친다(`합계 일치(병합 셀 금액 중복 제거)`). 업계 전체 시장표, 자산 구성표, 잔고·수탁고 열은 매출로 보지 않는다.

## 출력 구조 (`--out` 폴더)

| 파일 | 한 줄의 단위 | 주요 열 |
| --- | --- | --- |
| `status.csv` | 회사 | 다운로드·캐시·바이트·SHA-256·초, 정정 확인, `report_check`, 본문 추출, 표 수, 매출 구성 표 수·Finote 일치 수, `revenue_status`, 제품 후보 수, 오류 |
| `companies/<code>.json` | 회사 | `meta`(출처 전체), `sections`, `tables`, `breakdowns`, `products`, `kv_records`, `evidence`, `table_index` |
| `sections.csv` | 사업의 내용 하위 항목 | 항목 키(overview/products/materials/sales/risk/contracts_rnd/other/operations/facilities), 업종 구분(제조서비스업/금융업), 글자 수, 표 수 |
| `revenue_breakdowns.csv` | 매출 구성 표의 행 | 표 ID, 종류, 연결/별도, 열, 단위, 역할(item/total/subtotal/adjustment), 원문 금액, 억 원 환산, 공시 비중, 계산 비중, 합계 검산, Finote 매출 대비, 범위 판정, 상태 |
| `product_candidates.csv` | 제품·서비스 후보 | 후보, 판정(제품·서비스 후보/사업부문 후보/법인명으로 보임/지역명/임대 자산 후보/보유 부동산 후보), 표 ID·행·열, 출처 수, **review(비워 둠)** |
| `channel_shares.csv` | 판매경로 비중 | 표 ID, 경로, 비중(%), 합 검산, 상태(합 100%이고 이름이 겹치지 않을 때만 `공시 확인`, 아니면 `수동 검토 필요`와 이유) |
| `evidence.csv` | 근거 문장 | 차원, 검색어, 문장, 항목 |
| `kv_records.csv` | ‘구분/내용’ 2열 표 | 이름, 연간임대료(억 원), 임대차기간, 원문 항목 |
| `classification.json/csv` | 분류 사실 | 차원, 값, 비중, 상태, 검토 필요 여부, 근거, 근거 문장, 규칙 버전 |
| `run.json` | 실행 | API 호출 수·시간, 프로그램 버전 |
| `manual_review.csv` (pilot·holdout) | pilot: 분류 사실 / holdout: 회사 | 원문 대조 판정. pilot은 문장 기반 분류(✓/△/✗), holdout은 매출 구성·제품 후보 잡음·대표 산업 |
| `first_run.csv`(pilot), `first_run_status.csv`(holdout) | 회사 | 첫 실제 다운로드의 크기와 걸린 시간(오프라인 재실행은 0초로 기록되므로 따로 보관) |

`meta`에는 회사명, 종목코드, 고유번호, 사업연도, 보고서 종류, 접수번호와 날짜, Finote 접수번호, 정정 여부와 정정 목록, 원문 URL, 원본 파일명, 인코딩, 사업연도 시작·끝·개월, 수집 시각, 수집기·파서·추출기 버전, 검증 상태가 들어간다. 표 행에는 표 ID(`s{항목}t{순번}`)와 행·열 번호가 붙어 원문 위치를 되짚을 수 있다.

## 상태 값

| 상태 | 뜻 |
| --- | --- |
| 공시 확인 | 원문 표·문장에 그대로 있는 값(금액, 이름) |
| 공시 기반 계산 | 공시 값으로 계산한 값(비중, 억 원 환산, 여러 표 결합, 임대료 합) |
| 규칙 기반 추론 | 규칙이 붙인 이름·분류(사업 단서, 고객 유형, 표 종류). 모두 수동 검토 대상 |
| 수동 검토 필요 | 근거가 부족하거나 범위가 달라 사람이 원문을 봐야 함. 값이 `미확인`이면 근거를 찾지 못한 것 |
| 공시 미제공 / 파싱 실패 | ‘주요 제품’과 ‘매출’ 항목이 표 없이 ‘해당사항 없음’뿐이면 `공시 미제공`. 그 밖에 매출 구성 표를 찾지 못하면 둘을 가르지 못하므로 `revenue_status`에 ‘원문 확인’으로 남긴다. 본문 자체를 못 찾으면 `파싱 실패(코드)` |
| 수집 실패 | 다운로드 실패, API 오류 코드, 오프라인인데 캐시 없음 |

## 사람이 검토하는 방법

1. `product_candidates.csv`를 시트로 옮겨 `review` 열에 `승인` 또는 `제외`를 적는다.
2. `python3 finote_classify.py --in pilot --review 검토파일.csv` → `제외`한 후보는 분류에 쓰지 않는다.
   `--approved-only`를 붙이면 `승인`한 후보만 쓴다.
3. 분류 결과의 `review` 열이 ‘수동 검토 필요’인 값은 질문 설계에 바로 쓰지 않는다.

## 규칙을 고칠 때

1. 원문 표나 문장에서 틀린 예를 찾는다(회사·접수번호·표 ID·행).
2. 회사 이름을 조건에 넣지 말고 일반 규칙으로 고친다(예: `스마트폰(?!용)`, `not_with`, 중심어 우선).
3. `rules.json`의 해당 규칙에 `why`, `changed_in`을 적고 `version`을 올린다. 파서·추출기를 고치면 `PARSER_VERSION`/`EXTRACTOR_VERSION`/`CLASSIFIER_VERSION`을 올린다.
4. 틀린 예를 가상 공시로 바꿔 단위 테스트에 추가한다(실제 회사 원문은 저장소에 넣지 않는다).
5. `python3 -m unittest -v` → `python3 collect.py --offline ...` → `finote_classify.py`를 다시 돌리고, 파일럿 회귀 테스트(`tests/test_pilot_regression.py`)가 깨지면 원문을 다시 대조한 뒤에만 기대값을 고친다.
6. 고친 규칙은 고칠 때 보지 않은 회사에서 다시 검증해야 한다. 1차는 6개사(REPORT.md ④), 2차는 27개사 표본(`holdout/`, REPORT.md ⑥)으로 고쳤다. 다음 검증은 새 회사로 한다.
