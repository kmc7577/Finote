# Finote 사업보고서 보관 설정

사업보고서 원본 ZIP과 분석 JSON은 **비공개 Cloudflare R2**에 둔다. Supabase PostgreSQL에는 접수번호, 파일 해시, 분석 버전, 검토 후보, 지표 표기와 처리 기록을 남긴다. GitHub Actions의 임시 컴퓨터가 바뀌어도 보관된 원본으로 다시 시작할 수 있다. 수집기 PR #16이 선행 변경이다.

## 1. 계정 준비

아래 절차는 실제 자원과 권한을 만드는 작업이다. 요금, 저장 위치와 이용 조건을 확인한다. 로그인 정보와 키는 채팅·코드·이슈에 올리지 않는다.

1. [Cloudflare 대시보드](https://dash.cloudflare.com/)에서 R2 Object Storage에 전용 버킷을 만든다. 예시 이름은 `finote-archive`다. 기본 지역의 일반 R2 버킷을 사용한다. 공개 개발 URL, 공개 도메인과 자동 삭제 규칙은 꺼 둔다.
2. R2 API 토큰 관리에서 **Object Read & Write**를 해당 버킷에만 허용한다. Access Key ID와 Secret Access Key를 비밀번호 관리자에 저장한다. Cloudflare 전체 계정용 Global API Key를 쓰지 않는다.
3. [Supabase 대시보드](https://supabase.com/dashboard)에서 Finote 전용 프로젝트를 선택한다. SQL Editor에서 [초기 설정 SQL](../supabase/migrations/202612190001_collector.sql)을 소유자 권한으로 **한 번만** 실행한다. 기존에 같은 이름의 스키마나 역할이 있다면 중단한다. 테이블은 Data API에 노출할 필요가 없다.
4. 생성한 `finote_collector` 로그인에만 별도의 강한 비밀번호를 설정한다. 프로젝트의 역할 관리 화면에서 비밀번호 변경이 제공되면 그 기능을 사용한다. 또는 소유자로 연결한 psql에서 `\password finote_collector`로 설정한다. 비밀번호를 저장소의 SQL에 적지 않는다. 이 역할에는 전용 스키마의 조회와 추가만 허용한다.
5. Supabase **Connect → Session pooler**에서 호스트와 프로젝트 참조 ID를 확인한다. 포트 5432, 데이터베이스 postgres를 사용한다. 아래 예시의 괄호 부분을 실제 값으로 바꾼다. 비밀번호에 특수 문자가 있으면 URL 인코딩한다. 임의의 온라인 인코딩 사이트에 비밀번호를 붙여 넣지 않는다.

```text
postgresql://finote_collector.<프로젝트ID>:<전용비밀번호>@<세션풀러호스트>:5432/postgres
```

호스트는 `aws-0-ap-northeast-2.pooler.supabase.com` 같은 형태다. 인증서와 호스트명 검증을 코드에서 강제한다. URL 뒤에 쿼리 옵션을 붙이지 않는다. 관리자 계정, API 키, 트랜잭션 풀러 주소로는 실행할 수 없다.

## 2. GitHub 설정

[Finote → Settings → Secrets and variables → Actions](https://github.com/kmc7577/Finote/settings/secrets/actions)에서 **New repository secret**으로 다섯 개를 등록한다. 기존 DART_API_KEY는 유지한다.

| Secret 이름 | 저장할 값 |
|---|---|
| R2_ACCOUNT_ID | Cloudflare 계정 ID 32자리 |
| R2_BUCKET | 버킷 이름만 입력 |
| R2_ACCESS_KEY_ID | 전용 버킷의 Access Key ID |
| R2_SECRET_ACCESS_KEY | 해당 Secret Access Key |
| SUPABASE_DB_URL | 위에서 만든 수집 전용 세션 풀러 연결 문자열 |

## 3. 실제 연결 확인

워크플로가 기본 브랜치에 병합된 뒤 [Actions → Finote storage](https://github.com/kmc7577/Finote/actions/workflows/collector-storage.yml)에서 검토한 브랜치를 선택하고 **Run workflow**를 누른다. 자동 실행과 예약 수집은 없다. 검토하지 않은 브랜치에서 Secret을 사용하지 않는다.

1. 먼저 `check`를 실행한다. DB의 세 테이블과 조회·추가 권한을 확인하고, R2의 finote/annual/v1/probe/ 아래에 고정된 작은 테스트 JSON 한 개를 저장해 다시 읽는다. 이 파일은 이후 검사에도 재사용한다. DART 호출과 실제 공시 저장은 없다. 성공 문구는 `R2 write/read and PostgreSQL grants OK`다.
2. 이어서 `samsung`을 실행한다. 삼성전자 005930, 접수번호 20260310002820 한 건을 대상으로 한다. 최초 실행은 DART에서 최대 3회까지 요청한다. 별도 폴더로 복구한 뒤 DART 키 없이 재분석한 JSON과 저장된 JSON이 일치해야 통과한다.
3. 같은 버전에서 `samsung`을 다시 실행하면 처리 기록을 재사용한다. `DART 요청 0`과 오프라인 검증 성공을 확인한다. 수집 대상 확대 전 실제 비용, 용량, 재처리 기준을 확인한다.

실패한 경우 `missing_이름`은 해당 Secret, `invalid_session_pooler_url`은 사용자·호스트·포트·경로, `unexpected_database_privileges`는 전용 역할의 권한을 확인한다. `object_integrity_error`나 `source_conflict`는 원인 확인 전 원본을 교체하지 않는다. 보고서가 변경됐으면 정정본의 새 접수번호부터 대조한다. 개인 검토 CSV와 승인 내역은 이 버전에서 업로드하지 않는다. 별도 비공개 사본을 보관한다.

## 데이터와 재개 방식

- `finote/annual/v1/<접수번호>/<SHA-256>.zip`과 같은 경로의 `.json`은 각각 자기 내용의 해시를 쓴다. 조건부 쓰기 후 다시 읽어서 해시를 검증한다. 이 방식은 수집기의 덮어쓰기를 막는다. 버킷 자체의 삭제 방지나 독립 백업까지 제공하지는 않는다.
- `finote_archive.filings`는 접수번호별 원본을 추적한다. `extractions`는 입력 기업 정보와 파서 코드의 해시를 버전으로 사용한다. 원본만 저장된 경우 다음 실행은 R2 원본으로 재분석한다. 같은 접수번호의 원본은 고정하고, 파서 변경은 새 버전으로 추가한다.
- `attempts`는 실제 처리 시도의 결과와 DART 호출 수를 기록한다. 재사용만 한 건은 추가하지 않는다. 다운로드 후 DB 기록 직전 중단되면 참조가 없는 객체가 남거나 다음 실행에서 원본을 다시 요청할 수 있다. 저장과 DB 기록은 서로 다른 서비스의 작업이다. 완료 여부는 원본과 분석 레코드를 기준으로 판단한다.
- `review`는 원문 확인 대기다. `no_candidates`는 제품 등 후보가 없는 정상 분석이며, 지표는 따로 있을 수 있다. 분석 결과 레코드가 없는 상태는 미완료다. 자동 추출은 사용자의 승인이나 핵심 사업 확정을 뜻하지 않는다.
- `needs_review`가 참인 분석 실패는 다음 묶음을 막지 않도록 건너뛴다. 확인 후 대상만 지정해 `--retry-failed`로 다시 시도한다. 통신 중단과 호출 한도는 이후 실행에서 재시도할 수 있다. 인증정보가 노출될 수 있는 예외 본문은 출력하지 않는다.

## 로컬 복구와 테스트

저장소의 collector 폴더에서 Python 3.10 이상 가상환경을 사용한다. 설정은 위 이름의 환경변수에서 읽는다. 복구는 DART 키를 사용하지 않는다. 비어 있는 복구 폴더를 권장한다.

```sh
python3 -m pip install -r requirements-storage.txt
python3 snapshot.py
python3 vault.py check
python3 vault.py restore --codes 005930 --cache restored
python3 collect.py --offline --codes 005930 --cache restored --out reviewed_copy
```

원본과 현재 버전 JSON을 모두 확인하면 restored가 표시된다. 해당 버전이 없으면 raw_only가 표시되고 로컬 재분석이 가능하다. 원본과 추출 파일이 로컬 사본과 다르면 복구가 중단된다. 사용자 승인 파일을 대상으로 복구하지 않는다.

보관 명령은 `python3 vault.py sync --codes 005930 --limit 1 --max-requests 3`이다. --limit은 처리 대상 수, --max-requests는 재시도를 포함한 요청 상한이다. 여러 종목은 쉼표로 구분한다. 같은 버전에서 완료한 종목은 DB에서 건너뛴다. 중복 생략은 모든 객체의 현재 상태를 검사하지 않으므로 별도 복구 시험을 주기적으로 한다.

기본 `python3 -m unittest`는 별도 DB가 없으면 통합 테스트를 건너뛴다. 전체 시험은 PostgreSQL 16 임시 클러스터의 빈 finote_vault_test DB와 전용 Unix 소켓, moto[s3] 5.2.7을 사용했다. FINOTE_TEST_DSN은 새 임시 클러스터 전용이다. 테스트는 역할과 테이블을 생성하고 테스트 사이 테이블을 비운다. 실제 Supabase와 연결하지 않는다.
