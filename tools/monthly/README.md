# 월말 배수 검산 도구

[기획과 반영 순서](../../docs/naru-monthly-recovery.md)를 참조한다. Python 3.11 이상 표준 라이브러리만 사용한다. 웹, API 호출, 원격 저장소, 사용자 저장소와 독립적으로 실행된다.

```sh
PYTHONPATH=tools/market python3 -B -m unittest discover -s tools/monthly
```

## 입력과 처리 순서

1. 수집기에 이미 저장된 gzip JSON 한 건을 읽는다. 공시 목록의 접수번호로 기업 코드와 보고기간을 확인한 후 `Receipts(path).store(code,period,kind,compressed,source)`에 넘긴다. 시세 자료와 보관 DB를 Git에 추가하지 않는다. kind는 CFS, OFS, S다. 한 거래의 마지막에 db.commit()을 호출한다.
2. 동일 접수번호에서 서로 다른 응답이 들어오면 둘 다 보관하고 자동 선택을 막는다. 기간만 일치하는 다른 접수본을 반환하지 않는다. `exact`에 넣는 접수번호와 실제 공시일은 당시 접수 순서가 확정된 공시 목록에서 구한다. 과거에 보관하지 않은 최초 원문은 별도 확인이 필요하다. 이 단계가 신규 수집 예약을 설정하지는 않는다.
3. 재무상태표, 자본변동표, 주식 표, 주석에서 근거를 확인한다. `equity_after_hybrid`는 납입자본, 이익잉여금, 기타자본과 신종자본 합계가 지배자본인 구조 전용이다. 복합 계정은 기업별 대조를 먼저 한다. `verify`로 후보 한 행과 기존 선택 기록, 금융위 월말 튜플(종가, 상장수, 시총, 거래량), 공시 튜플(코드, 공개일, 결산월)을 교차 검증한다. 원화·주 단위이며 날짜는 YYYYMMDD다. 이 도구만으로 원문상 권리와 회계 분류를 승인하지 않는다.
4. 품질 검사를 거친 동일 방법의 월말별 양수 배수 사전을 대상, 비교사 순서로 `compare`에 넘긴다. 비교사는 둘 또는 셋이다. 누락은 키를 생략한다. 명시된 0, 음수와 중복 월은 오류로 취급한다. 관측 시점이 없으면 반환값은 None이다. `weighted`의 선택 값은 0부터 시작하는 후보 번호다. 실적, 추천법, 후보, 기간은 선택 과정에서 변하지 않는다.

## 검토 기록

- 초보자 관점에서 비교사 선택만 바꾸면 사업 실적은 유지되고 예상 한 주 가치만 바뀌어야 한다. 모름과 취소는 원래 비중으로 돌아온다. 기간이 짧은 경우 쓸 수 있는 달이 적다는 점을 먼저 알린다. 실제 화면과 사용자는 검증 대상에서 제외했다.
- 전문가 관점에서 자체 20배와 후보 15배·9배이면 15.2배, 첫 후보 선택 15.8배, 둘째 후보 선택 14.6배다. 과거 값 덮어쓰기, 당일·미래 공시, 0 거래량, 신종자본 중복 차감과 우선주 부채 재차감을 경계값으로 확인한다.
- 짧은 입력에서 최근 세 달을 찾다가 인덱스 오류가 생겼다. 입력에 존재하는 최근 최대 세 달만 확인하도록 고치고 1~2개월 테스트로 재검증했다. 공통 월 6개 미만을 일괄 금지하지 않으며 실서비스 적용 승인을 의미하지 않는다.

## Q3.25–Q3.26 자료 갱신 모의 운용

`run_sources.py`는 `--fsc-transport`와 `--dart-transport`로 받은 호출 함수를 사용한다. 금융위 기준일별 시세·상장 주식 수는 기존 `tools/market/collector.py`의 페이지·종가·시가총액 검사를 통과해야 한다. DART 목록은 정정 이력을 포함해 완전한 페이지를 저장한다. 상세 JSON과 원문 ZIP은 `dart_collector.py`에서 접수번호별 원본을 먼저 커밋한 뒤 캐시를 전환한다. 본문이 바뀐 동일 접수번호는 조회에서 제외된다. 기존 비공개 Q3.20 스크립트의 대응 함수는 `collect.py:listings`와 `normalize39.py:details`, `normalize39.py:original`이다. 자료를 이 도구에 넘길 때 목록은 `last_reprt_at=N`으로 지정한다.

`--plan`은 비공개 JSON이다. `day`, `session`, `corporations`에 기준일, 확정된 `open` 또는 `closed`, 종목별 DART 고유번호를 넣는다. `excused`는 상장 전·상장 폐지·거래 중단이 자료로 확인된 종목만 사용한다. `documents`의 정정 전후 접수번호와 `details`의 `year`, `report`, `scope`는 공시 목록과 결산기간에 따라 명시한다. 원화 숫자와 주식 수의 단위나 주식 종류가 일치하지 않을 때 회사별 가정을 자동 적용하지 않는다.

승인된 호출 함수의 인터페이스는 금융위 `request(kind, day, page, size) -> bytes`와 DART `request(endpoint, **params) -> dict | bytes`다. DART JSON은 딕셔너리, `document.xml`은 ZIP 바이트로 전달한다. 금융위의 승인된 호출 함수는 기존 `collector.fetch`로 위임할 수 있다. 네트워크 없이 같은 경로를 시험하려면 다음 명령을 사용한다.

```sh
PYTHONPATH=tools/market python3 -B -m unittest discover -s tools/monthly -v
PYTHONPATH=tools/market python3 -B tools/monthly/replay_q323.py \
  --archive-root /workspace/outputs --output /private/replay/new-run --pilot
PYTHONPATH=tools/market python3 -B tools/monthly/replay_q323.py \
  --archive-root /workspace/outputs --output /private/replay/new-run
```

1. 금융위 최신 거래일과 확정된 거래일 달력을 대조한다. 마지막 처리일 다음 날부터 사흘 연휴도 한 날짜씩 지나며 DART 누락을 확인한다. 날짜에 시세가 0행이라고 휴장으로 판단하지 않는다. 부분 응답은 다음 번에 같은 날짜부터 요청한다.
2. `sources-YYYYMMDD.json`에 검산을 거친 관측과 `normalizationReady`를 추가한다. 관측은 양수 배수, 종목, 평가법, 접수번호, 결산월을 사용한다. `missing`의 각 항목은 `[종목,방법,미산출사유]`다. 근거 부족·미확인 등 허용된 사유는 `update.py`에 정의돼 있다. 기존 비공개 정규화 도구로 단위, 상장 수, 시점과 계정 범위를 대조한다. 접수일이 같거나 최신 정정본이 여럿인 경우에는 검토 전까지 값을 확정할 수 없다. 회사별 가정은 근거와 유효 범위를 함께 검토한 뒤 명시된 버전에 포함한다.
3. 다음 달 첫 거래일이 확인되면 직전 달 최종 거래일을 확정한다. 같은 달 안에서 먼저 확정하려면 `monthEndConfirmed`와 `monthEndSource`에 검증한 거래소 달력의 근거를 넘긴다. 검산이 끝난 월말에 관측 또는 미산출 사유가 종목별로 있어야 한다. 과거 추출 수정은 근거가 있는 `Checkpoint.correct_month`로 처리한다.
4. `run_update.py`가 격리된 체크포인트에 일별 변경을 커밋하고 비교 결과와 버전을 계산한다. 정상 완료 시에만 웹 검증용 파일을 교체한다. `members[기업]`의 순서가 `groups[기업][방법].values`와 대응한다. `webBuild`에 검증할 웹 버전을 넣는다. 중간 실패 이후에는 직전 묶음을 계속 사용하고 `pending` 이후 날짜를 다시 처리한다. 자료 수집과 사이트 배포는 별도 작업이다.
5. [예약 작업 예시](examples/naru-monthly-replay.yml.example)는 현재 비활성 파일이다. 운영 승인 이후 접근이 제한된 전용 러너, 운영 입력 생성, 별도 배포 승인과 중단 기준을 확인한 다음 기본 브랜치에서 `.github/workflows/naru-monthly-replay.yml`로 등록한다. 현재의 금융위 작업은 기존 고정 범위용이며 이 단계의 일별 자동화 경로가 아니다. 공개 실행 기록에는 집계만 남기고 입력과 임시 DB는 전용 파일시스템에 둔다.
