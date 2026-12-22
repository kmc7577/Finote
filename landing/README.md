# 나루 웹사이트 (소개 페이지 + 간단분석)

Finote(새 이름 나루)의 새 웹사이트입니다. Next.js와 Tailwind CSS로 만들고, 빌드하면 정적 파일(`out/`)로 나옵니다.

| 주소 | 파일 | 내용 |
| --- | --- | --- |
| `/` | `app/page.tsx` | 소개 페이지 |
| `/analyze/` | `app/analyze/page.tsx` → `components/analyze/` | 간단분석: 회사 찾기 → 질문 → 실적 전망 → 평가법 → 리포트 |

## Q3.1 제품별 분석

Q3.0(#45)의 워커와 #44의 계산 규칙을 유지한다. Q2.9.1 실행 20261222-432765에서 선정한 200개사 970문항을 `q31/catalog.json`과 회사별 JSON에 분리했다. 목록에서 회사를 고르면 해당 버전의 입력만 불러온다. 나머지 회사와 과거 기록은 기존 경로를 유지한다. 새 제품별 답변은 브라우저 창(탭)의 `sessionStorage`에만 두므로 새로고침과 뒤로 가기에는 남고 창을 닫으면 사라진다. 단계는 주소 끝에 적는다(예: `#d271560/2`). 리포트의 상세 PDF는 `lib/research-pdf.ts`에서 만든다.

빌드 후 저장소 루트에서 다음을 실행한다. 마지막 명령에는 별도로 보존한 Q2.9.1 기준 자료가 필요하다.

```sh
(cd landing && npm run build && npx tsc --noEmit)
node --test tests/*.test.cjs
node scripts/finote-qa-all.cjs
node scripts/naru-q31-compare.cjs /path/to/naru-q291
```

기존 앱 회귀 검사와 제품별 워커 대조는 별개다. 복원 시 #45의 코드와 데이터를 한 세트로 다시 빌드한다. 저장 키나 사용자 기록을 변경할 필요가 없다.

## 계산은 기존 앱(`../dist`)의 것을 그대로 씁니다

- `npm run dev`·`npm run build` 전에 `scripts/build-engine.mjs`가 `../dist`의 스크립트를 `public/engine/`으로 복사합니다(저장소에 넣지 않음). 질문 문구·보기·계산을 바꾸려면 `../dist` 쪽을 고치고 다시 빌드합니다.
- 화면(React)은 `components/analyze/`에 새로 만들었습니다. `SamsungFlow.tsx`는 `dist/simple/samsung-view.js`, `GeneralFlow.tsx`는 `dist/question-view.js`의 흐름을 옮긴 것이라 질문 수나 순서가 바뀌면 이 두 파일도 맞춰야 합니다.
- 같은 스크립트가 제품별 분석용 파일도 만듭니다. `public/engine/company/<종목코드>.js`는 그 회사의 자료만 담은 계산 워커이고, 모든 회사가 함께 쓰는 계산 코드는 `projection-core.js`입니다. 회사 찾기 화면은 이름표(`lib/company-index.json`, 저장소에 포함)만 쓰므로 전체 계산 자료를 받지 않습니다. 전체 자료를 담은 `projection-worker.js`는 대조 검사(`scripts/naru-q3*-compare.cjs`)에만 씁니다. 회사 소개의 매출 그림은 `engine/overview/`에 미리 저장합니다.
- `lib/engine.ts`가 엔진을 불러오고 React와 연결합니다. 평가법 계산기 16개의 안쪽 화면은 엔진이 그리고, `public/engine/engine.css`(기존 CSS를 `.engine` 아래로 감싼 것)로 꾸밉니다.
- 저장 키(`finote-preview-03` 등)는 바꾸지 않습니다. 바꾸면 이전에 저장한 분석을 읽지 못합니다.

## 실행

```sh
npm install
npm run dev      # http://localhost:3000 (간단분석은 /analyze/)
npm run build    # out/ 폴더에 정적 파일 생성
```

## 배포 위치에 맞추기

| 상황 | 설정 |
| --- | --- |
| 하위 폴더(예: `/landing/`)에 올림 | `BASE_PATH=/landing npm run build` |
| 상대 경로만 되는 곳(예: claude.ai 미리보기) | `ASSET_PREFIX=. NEXT_PUBLIC_APP_INDEX=index.html npm run build` |

## 회사 로고

회사 찾기 목록과 회사 소개의 로고는 [Logo.dev](https://www.logo.dev)에서 종목코드로 불러온다. 로고 파일은 저장소에 두지 않는다.

- 공개용 키(`pk_`)를 `NEXT_PUBLIC_LOGO_DEV_KEY`에 넣고 빌드한다. 로컬에서는 git이 무시하는 `landing/.env.local`을 쓴다. 비밀 키(`sk_`)는 쓰지 않는다.
- 키가 없거나 로고를 불러오지 못하면 회사 첫 글자를 보여 준다. 키가 있을 때만 분석 화면 아래에 상표 안내와 출처 링크가 나온다.
- Logo.dev는 로고를 쓸 권리를 주지 않는다. 정식 공개 전에 사용 조건을 확인한다.

## 내용 원칙

- 화면의 숫자는 가상 회사 예시뿐입니다. 실제 기업 숫자나 근거 없는 이용자 수·별점은 넣지 않습니다.
- 한 주의 가치는 가정에 따른 계산값이며 주가 예측이나 매매 신호로 표현하지 않습니다([AGENTS.md](../AGENTS.md)).
- 예시 계산: 매출 100억 원 × (1 + 답의 눈금), 순이익률 10%, 주식 100만 주, 배수 15배. ‘조금’은 5%, ‘많이’는 10%입니다.

## Q3.0 제품별 분석 (이전 버전)

클로드 홈페이지 f4379c0 위에 Q2.9.1 엔진 1efe8b9를 연결한다. 소개 페이지와 공통 디자인은 그대로 둔다. 분석 화면에서 삼성전자 `/analyze/#ss`와 오리온 `/analyze/#d271560`만 제품별 질문으로 시작한다. 나머지 회사는 기존 화면을 사용한다.

- `q30/pilot.json`은 Q2.9.1 실행 20261222-432765에서 그대로 유지한 삼성전자와 오리온의 Q2.9 입력이다. 주당가치 스냅샷은 테스트에서만 비교한다. 홈페이지는 답마다 계산한다.
- `q30/scripts.json`에 #44 검증 환경의 순서를 기록했다. `q30/runtime`에는 홈페이지 엔진과 다른 #44 파일만 원본 그대로 보관한다. 나머지는 기존 스크립트를 재사용한다. `bootstrap.js`는 같은 버전의 검사용 app.js 정의부와 빈 상태를 사용한다. 빌드 시 외부 저장소나 인증 정보가 필요 없다.
- `scripts/build-engine.mjs`가 별도 워커를 생성한다. 두 엔진은 전역 변수와 저장 공간을 공유하지 않는다. 질문 ID별 선택지 0~6을 전달한다. 답을 수정하면 전체 응답에서 기존 선택을 대체하고 다시 계산한다. 가장 최근 요청 결과만 표시한다.
- `ProductFlow`는 project의 결과에서 methods, report, effect를 호출한 워커 응답을 표시한다. 16개 중 주당 원화 가치로 비교할 수 있고 추천 또는 사용 가능한 방법만 선택 버튼으로 제공한다. 나머지는 사유를 표시한다. 개별 효과는 다른 답을 유지하고 그 문항만 되돌린 차이다.
- 기존 기록은 ‘기존 분석과 저장 기록 열기’ 또는 ‘이어서 할 분석’으로 연다. 이전 저장 키와 스키마를 유지한다. 제품별 답은 현재 화면의 메모리에만 보관하며 이 경로의 저장과 PDF 내보내기는 구현하지 않았다.

### 재현

저장소 루트에서 `node --test tests/*.test.cjs`와 `node scripts/finote-qa-all.cjs`를 실행한다. landing에서 `npm run build`와 `npx tsc --noEmit`을 실행한다. 빌드 후 루트에서 `node scripts/naru-q30-compare.cjs /path/to/naru-q291`로 압축 해제한 이관 묶음을 비교한다. 200곳의 기준 전망과 970개 단독 +5% 응답을 대조하며 이 파일은 홈페이지에 복사하지 않는다.

초보자 관점에서는 직접 숫자를 입력하지 않고 제품명, 답의 범위와 전망 변화를 읽을 수 있는지 확인한다. 전문가 관점에서는 첫 문항만 조금 증가로, 나머지는 비슷함으로 놓는다. 삼성전자는 PBR 기준 438,631원에서 440,770원, 오리온은 PER 기준 208,150원에서 218,765원으로 바뀐다. 다른 평가법으로 바꾸고 다시 돌아오면 값이 복원되어야 한다. 모름과 건너뛰기는 기준값을 유지한다. 이는 입력 가정의 결과다.

저장 기록 변환과 실제 이용자 검증은 별도로 진행한다.
