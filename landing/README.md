# 나루 웹사이트 (소개 페이지 + 간단분석)

Finote(새 이름 나루)의 새 웹사이트입니다. Next.js와 Tailwind CSS로 만들고, 빌드하면 정적 파일(`out/`)로 나옵니다.

| 주소 | 파일 | 내용 |
| --- | --- | --- |
| `/` | `app/page.tsx` | 소개 페이지 |
| `/analyze/` | `app/analyze/page.tsx` → `components/analyze/` | 간단분석: 회사 찾기 → 질문 → 실적 전망 → 평가법 → 리포트 |

## 계산은 기존 앱(`../dist`)의 것을 그대로 씁니다

- `npm run dev`·`npm run build` 전에 `scripts/build-engine.mjs`가 `../dist`의 스크립트를 `public/engine/`으로 복사합니다(저장소에 넣지 않음). 질문 문구·보기·계산을 바꾸려면 `../dist` 쪽을 고치고 다시 빌드합니다.
- 화면(React)은 `components/analyze/`에 새로 만들었습니다. `SamsungFlow.tsx`는 `dist/simple/samsung-view.js`, `GeneralFlow.tsx`는 `dist/question-view.js`의 흐름을 옮긴 것이라 질문 수나 순서가 바뀌면 이 두 파일도 맞춰야 합니다.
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

## 내용 원칙

- 화면의 숫자는 가상 회사 예시뿐입니다. 실제 기업 숫자나 근거 없는 이용자 수·별점은 넣지 않습니다.
- 한 주의 가치는 가정에 따른 계산값이며 주가 예측이나 매매 신호로 표현하지 않습니다([AGENTS.md](../AGENTS.md)).
- 예시 계산: 매출 100억 원 × (1 + 답의 눈금), 순이익률 10%, 주식 100만 주, 배수 15배. ‘조금’은 5%, ‘많이’는 10%입니다.
