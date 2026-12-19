# Finote 사업보고서 수집기

Drive의 Finote Collector v4 검토본에서 사업보고서 수집·분류와 관련 테스트를 분리했다. 앱의 재무 수치, 질문, 평가식과 사용자 기록은 변경하지 않는다. 의견 수집과 다른 종류의 공시 검색은 이 도구의 범위 밖이다.

## 처음 실행

Python 3.10 이상과 표준 라이브러리를 사용한다. 저장소 루트에서 다음 순서로 실행한다. 별도 압축본에 이미 inputs.jsonl이 들어 있다면 해당 폴더에서 snapshot.py 단계를 건너뛴다.

```sh
cd collector
python3 snapshot.py
python3 -m unittest
python3 collect.py --codes all --plan --out plan
```

여기까지 외부 호출은 없다. snapshot.py는 저장소의 dart-archive.js와 audit-statements.js에서 종목·접수번호를 읽고, 다른 내용으로 저장된 입력은 덮어쓰지 않는다. 기준 커밋 b70c690에서 2,446건이 Drive 입력과 바이트 단위로 일치한다. 2025년 결산 사업보고서의 특정 접수번호를 고정한 목록이다. 최신 정정본을 자동 검색하지 않는다. 대상 목록을 갱신할 때는 이전 목록과 보관 경로를 유지하고 변경된 접수번호를 별도로 검토한다.

## 실수집 및 재개

환경변수 DART_API_KEY를 설정한 실행 환경에서 아래 명령은 삼성전자, SK리츠, 대신증권, 현대건설 공시를 요청한다. 키를 소스, 로그, 명령 인자에 쓰지 않는다. 기본 pilot은 v4의 기존 6개사다.

```sh
python3 collect.py --codes 005930,395400,003540,000720 --max-requests 8 --workers 1
python3 verify_pilot.py
python3 collect.py --codes 005930,395400,003540,000720 --offline
```

- GitHub의 Finote annual report check는 위 4건만 검사한다. 검토 브랜치에서 워크플로 파일을 바꿔 푸시할 때 실행하며 기본 브랜치에 등록된 뒤에는 수동 실행도 가능하다. Secret은 다운로드 단계에서만 사용한다. 원문·후보를 앱에 보내거나 공개 아티팩트로 업로드하지 않는다. **러너 종료 시 캐시가 사라진다.** 같은 실행 안에서만 재사용을 검증한다.
- 장기 수집은 먼저 지속 저장소에 입력, 캐시와 출력 폴더를 확보한다. 중단 후 같은 입력과 --codes, --cache, --out으로 재실행한다. 다른 대상 묶음은 별도 --out을 쓰고 공통 --cache로 완료 건을 재사용할 수 있다. 처리 결과는 원문별로 SQLite에 기록하고 최종 CSV는 파일별로 교체한다. 중단 직후에는 CSV가 오래된 결과일 수 있다.
- 기본 신규 요청 대상은 50건이다. --limit은 **신규 다운로드 대상 수**를 제한한다. 같은 목록에서 다음 실행은 다음 묶음으로 넘어간다. 고정 표본은 --codes에 명시한다. --continuous는 대상 수 제한만 해제한다. --max-requests는 재시도를 포함한 실행당 HTTP 상한이다. 일일 한도와 별도로 관리한다.
- 다운로드는 순차 처리한다. 요청 간 기본 간격은 1초, 소켓 대기는 120초다. 통신 오류, 5xx, 잘린 ZIP은 최대 세 번 시도한다. --workers는 분석 작업자 수다. 요청 수를 늘리지 않는다. 원문 ZIP과 본문 XML에는 각각 64 MiB 상한이 있다.
- --offline은 캐시만 사용한다. --reparse는 추출 결과를 다시 만든다. --retry-failed는 기록된 실패도 재시도한다. ZIP이 손상된 경우 두 번째 실행에 이 옵션을 사용해 다시 받을 수 있다. 포맷·제목 오류는 접수번호와 원문을 먼저 확인한다.

## 결과 읽기

| 파일 | 살펴볼 내용 |
|---|---|
| output/status.csv | 회사별 상태, 후보·지표 수, 검토 이유와 원문 링크. 미처리·오류는 수량이 비어 있고, 분석했으나 찾지 못했으면 0이다. |
| output/candidates.csv | 제품·서비스, 명시된 사업부문, 임대자산 이름의 출처. 열 제목과 원문을 확인한다. |
| output/signals.csv | 업종별 지표 표기와 표·행·열. 같은 표기는 첫 위치만 남긴다. 예를 들어 공실면적(평)은 지표 이름이며 공실률 수치로 사용하지 않는다. |
| output/progress.json | completed에 후보가 없는 정상 분석도 포함한다. failed는 오류, remaining은 미확정 건, http_requests는 실제 시도 횟수다. |
| cache/접수번호.zip 및 .json | 원본과 추출 결과. JSON은 원본 SHA-256, 구역별 본문, section_order, 후보와 지표 위치를 담는다. |
| cache/history.sqlite3 | 코드와 입력, 파일 메타데이터를 대조해 재사용한다. 이동 후 재분석될 수 있다. |

대상표 순번은 II장의 개요·제품·매출 구역에서 파서가 인식한 표만 센다. 표, 행과 열은 1부터 시작하며 병합된 빈칸도 열에 포함한다. section_order의 구역 내 줄 번호는 0부터 시작한다. 원문에서 정확히 읽은 셀도 핵심 사업인지는 별도 확인한다. 특히 금융 계열사, 지주회사, 자산명 없이 구분·내용만 적힌 리츠 표는 수동 대조한다.

review는 후보 검토 대기, no_candidates는 본문 분석을 마쳤으나 제품 등 후보를 찾지 못한 상태다. 지표 표기는 따로 있을 수 있다. pending은 미처리다. 실패·대기가 있으면 종료 코드 2다. progress.json의 stop이 batch_limit 또는 request_budget이면 대상·요청 한도를, dart_020 또는 http_429면 서비스 제한을 확인한다. section_missing은 II장, title_missing과 wrong_report는 문서 제목을 확인한다. 원문이 없다는 응답인 dart_013·dart_014는 기록해 자동 반복을 막는다.

## 승인과 분류

candidates.csv를 별도 reviewed.csv로 복사하고 종목코드와 접수번호를 텍스트로 유지한다. 원문, 실제 사업기간, 연결 범위와 사업 적합성을 대조한 뒤 마지막 열에만 승인이라고 적는다. 예를 들어 SK리츠의 2025년 10~12월과 롯데리츠의 7~12월은 연간 실적과 직접 비교할 수 없다.

```sh
python3 collect.py --approve reviewed.csv --out output --cache cache
python3 finote_classify.py --snapshot inputs.jsonl --products output/products.csv --out classified
```

승인은 입력 목록과 같은 캐시의 원본 해시, 항목과 위치가 일치해야 한다. 예전 캐시는 --offline --reparse로 새 JSON을 만든 뒤 검토한다. products.csv는 이번 승인 전체로 교체하며 이전 파일은 해시 이름으로 보관한다. candidates.csv에 직접 표시한 검토 내역이 있으면 수집을 멈춘다. 이 경우 reviewed.csv로 옮기거나 새 출력 경로를 쓴다. 분류 결과는 조사 단서이며 사업 비중이나 예상 실적으로 환산하지 않는다.

## 외부 호출 없는 재개 시험

```sh
python3 benchmark.py
python3 benchmark.py --batch 2446 --workers 2
```

합성 XML로 분할 실행과 일괄 실행의 후보 CSV 해시, 반복 다운로드·분석 횟수를 비교한다. 실행 시간은 실서버 소요 시간으로 해석할 수 없다.

## 외부 보관

별도 설치와 설정이 필요한 R2·Supabase 연동은 [저장소 연결 및 복구 가이드](../docs/collector-storage.md)에 정리했다. 기존 collect.py는 외부 보관을 자동 실행하지 않는다.
