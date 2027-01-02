# Q6.06 모바일 화면과 손익 설명 검사

저장소 루트에서 실행한다. 준비물은 TypeScript를 직접 실행할 수 있는 Node.js, Python 3, Playwright, Chromium, PyMuPDF와 같은 버전의 엔진 및 기업 데이터를 포함한 베타 정적 빌드다. 검사에는 임시 브라우저와 가상 답변만 쓴다. 사용 중인 브라우저, 설문 서버, 운영 사이트에 연결하지 않는다.

## 터치와 그래프

```sh
export SITE="$PWD/landing/out"
export NARU_Q532_ENGINE="$SITE/engine"
node --test tests/naru-q606-bridge.test.cjs
python3 -B tools/q606/mobile.py "$SITE"
```

Chromium의 기본 경로는 `/usr/bin/chromium`이다. 다른 위치라면 `CHROMIUM`으로 지정한다. 모바일 검사는 정적 파일을 가로채서 읽는다. 일반 동작과 동작 줄이기에서 돛단배 수면과 양쪽 선 끝 좌표, 연속 탭, 건너뛰기 위치, 키보드 선택, 가로 전환, 글자 확대를 확인한다.

이전 정적 빌드의 엔진 폴더가 있다면 `node tools/q598/parity.cjs "$OLD_ENGINE" "$NARU_Q532_ENGINE"`으로 비교할 수 있다. 각 문항 하나씩 7가지 상태로 바꾸고 나머지는 유지한다. 16개 평가법의 보류 상태도 비교한다. 모든 문항의 조합을 열거하는 검사는 아니다.

## PDF 생성과 다운로드

아래 명령은 출처 표기가 켜진 베타 빌드용이다. 빌드와 PDF 생성기의 `NEXT_PUBLIC_NARU_BETA` 설정을 맞춘다. 기본 경로가 루트라면 브라우저 검사가 임시 서버를 연다. 경로 접두사가 있으면 해당 정적 파일만 제공하는 로컬 서버를 준비하고 `LOCAL_REPORT_SITE`를 예를 들어 `http://127.0.0.1:3000/q606`으로 설정한다.

```sh
export NEXT_PUBLIC_NARU_BETA=1
out=$(mktemp -d)
for mode in review basis; do
  node tools/q590/reports.cjs "$out/$mode" "--$mode" || exit 1
  python3 -B tools/q590/check.py "$out/$mode" || exit 1
  python3 -B tools/q590/browser.py "$out/$mode" || exit 1
done
```

- `--review`는 200개사, 추가 시나리오와 16개 평가법의 교육 예시를 만든다. 모바일 비교 화면의 삼성전자 사례는 선택지 인덱스 3과 1을 번갈아 고르고 첫 비교기업을 선택한 `005930.pdf`다. `samsung.pdf`는 모든 답을 인덱스 3으로 고르고 비교를 건너뛴 별도 사례다.
- `--basis`는 판매보증비, 세금 또는 중단 사업이 기준에 영향을 주는 세 기업을 검사한다. 실제로 비교기업을 묻는 경우에만 첫 회사를 고른다. 이 조건이 다르면 표지 금액이 같아도 부록이 달라질 수 있다.
- 브라우저는 내려받은 PDF와 기준 파일의 쪽수, 표지 금액과 페이지별 텍스트를 대조한다. 생성일과 공백은 비교에서 제외한다. `TEST_SURVEY=local`은 기기 내 응답을 지원하는 빌드에서만 사용한다.
