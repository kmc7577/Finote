# Q5.24 · 나루 내부 리허설 후보

[Q5.20](../q520/README.md) 위에 [변화 폭 연구](../q521/README.md), 질문과 설명 개선, [초대 전용 환경](../q523/README.md)을 순서대로 쌓았다. 이 브랜치를 병합하거나 외부 베타로 배포하지 않았다.

## 무엇이 달라졌나

- 실적 질문 836개와 200개사의 기존 평가법을 그대로 쓴다. 주당가치가 계산되는 200개사를 전부 일반 베타 승인으로 간주하지 않는다. 3문항 이하인 기업과 비교기업 선택이 없는 방법도 기존대로 구분한다.
- 계산 근거를 검토한 31개사는 별도 입력 버전을 쓴다. 변경 전 링크와 저장 자료는 기존 버전으로 열고 새 분석에서만 최신 입력을 선택한다. 과거 답, 개인 메모, 설문은 자동 변환하지 않는다.
- 회사 소개에 질문 수와 건너뛰는 방법을 먼저 보여 준다. 보기 옆에서는 누가 정한 폭인지, 답한 뒤에는 무엇을 얼마나 바꾸는지 보여 준다. 재무 비율만으로 보이지 않던 매출과 영업이익의 증감액을 전망 첫 줄에 추가했다.
- 추천 사유 200개를 사업과 적용 범위, 실제 계산 방식에 맞춰 확인했다. 23건은 문항과 설명이 어긋나거나 오해 가능성이 있어 고쳤고 156건은 내부 검토 용어나 지나친 축약을 손봤다. 21건은 유지했다. 삼성물산 건설, 카카오 광고와 쇼핑, JYP 음반과 음원 등이 예다. 회사·입력 버전·원문이 맞을 때만 교체하고 뒤에 붙는 경고는 보존한다.
- 리포트 첫 부분에 실제 계산에 쓰인 한 주당 이익·순자산과 배수, 또는 현재 가치로 환산한 항목을 연결한다. 비교기업 선택은 실적에 영향을 주지 않는다. 회사의 예상 한 주 가치를 시장가격이나 투자의견으로 제시하지 않는다.

## 검사 순서

Node 24, Python 3.12와 Playwright Chromium, PyMuPDF를 쓴다. 저장소 외부에 빈 결과 폴더를 만들고 RESULTS로 지정한다. 아래 검사는 격리한 가상 입력만 쓴다. 실제 접수 DB나 기존 개인 분석이 있는 브라우저를 연결하지 않는다.

1. `node --test tests/*.test.cjs`, `node scripts/finote-qa-all.cjs`, `python -B tools/q523/test_beta.py -v`를 실행한다.
2. [베타 빌드 지침](../q523/README.md)에 따라 BASE_PATH=/q524에서 로고 키를 비우고 초대 및 설문 시험 플래그를 켜서 빌드한다. 테스트용 주소를 만들지 않고 `python -B tools/q524/invite.py`로 실제 빌드를 루프백에서만 열어 본다. 이 명령은 임시 폴더와 일회용 초대를 쓰고 종료 시 삭제한다.
3. 일반 미리보기 빌드는 초대 플래그 없이 BASE_PATH=/q524, NEXT_PUBLIC_NARU_SURVEY=1로 landing에서 `npm run build`, `npx tsc --noEmit`, `npx eslint .`를 실행한다. 개발용 설문 서버를 외부에 공개하지 않는다.
4. 저장소 루트에서 아래와 같이 계산과 PDF를 다시 대조한다.

```sh
mkdir -p "$RESULTS/auto"
export NARU_PDF_CHECK="$PWD/tools/q53/check_pdf.py"
node scripts/naru-q49-check.cjs "$RESULTS/auto" auto
python -B tools/q54/independent.py landing/public/engine "$RESULTS/auto"
python -B tools/q512/paths.py "$RESULTS"
python -B tools/q521/verify.py "$RESULTS"
python -B tools/q524/audit.py "$Q520_AUTO" "$RESULTS/auto" "$RESULTS"
```

5. 웹 검증은 추가로 `$RESULTS/test/root/q524`를 landing/out에 연결한 격리 복사본 또는 링크로 준비한다. 빈 가상 DB를 사용하는 로컬 전용 서버에서만 실행한다.

```sh
python -B tools/q519/survey.py serve --root "$RESULTS/test/root" --db "$RESULTS/test/run.sqlite" --port 3520
# 같은 작업공간의 별도 터미널
URL=http://127.0.0.1:3520/q524/
python -B tools/q519/browser.py "$URL" "$RESULTS/browser" --resume
python -B tools/q519/recovery.py "$RESULTS" --q524
python -B tools/q517/touch.py "$URL"
python -B tools/q517/reopen.py "$URL" --q524 042700 010130 192820 114810 014830 000890
mkdir -p "$RESULTS/focus"
python -B tools/q524/focus.py "$RESULTS/focus"
python -B tools/q524/reasons.py "$RESULTS/reasons"
```

## 운영 전 남은 조건

개발용 미리보기와 외부 참여용 초대 서버를 분리한다. 초대와 설문은 별도 저장소를 사용하고, 분석 전망이나 메모를 전송하지 않는다. 베타 중 집계는 참여자 수가 아닌 접수 건수다. 같은 삭제 키의 재시도만 중복에서 제외한다. 세션 종료 뒤에도 같은 브라우저의 삭제 기록을 사용할 수 있게 한다.

기존 계산 엔진이 전역 변수를 읽어야 해서 앱 페이지의 스크립트 정책에는 `unsafe-eval` 예외가 있다. 초대와 철회 화면에는 허용하지 않는다. 외부 운영 전 TLS와 프록시 정책, 접근권한·로그·정리 작업·장애 복구, 개인정보 안내와 원자료 이용 조건을 점검하고 실제 휴대폰·태블릿·컴퓨터로 리허설한다. 기기 분실이나 브라우저 저장소 초기화로 삭제 키를 잃는 경우의 안내도 확인한다. 실제 사용자의 이해도나 외부 인프라의 안전성은 자동 검사만으로 입증할 수 없다.
