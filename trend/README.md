# Finote 추세 모드(S2)

명세: [docs/s2-trend-mode.md](../docs/s2-trend-mode.md) · 규칙 버전 `S2-2026-12-15`

기업을 고르면 비즈니스 모델을 먼저 설명하고, 아무것도 바꾸지 않으면 최근 4년 흐름(중간값)이 내년에도 이어진다고 보고 계산한다. 흐름에서 벗어날 것 같은 항목만 골라 바꾼다. 기존 V2(`dist/`)와 S1(`simple/`) 파일은 고치지 않고, S1의 계산·표시 함수와 화면 모양을 그대로 가져다 쓴다.

## 열기

`finote-trend.html` 하나만 있으면 된다. 외부 라이브러리·글꼴·네트워크를 쓰지 않는다(공시 원문 링크만 새 창으로 연다). 브라우저 저장은 이 화면 전용 키(`finote-trend-s2`)만 쓴다. iPad Safari는 저장 내용을 지울 수 있으므로 ‘저장·불러오기’에서 JSON으로 내보내 둔다(`Finote-*.json`은 `.gitignore` 대상이다).

## 파일

| 파일 | 내용 |
|---|---|
| `src/data.js` | 실제 기업 3곳 실적(`dist/finance.js`에서)과 업종 지표(ECOS·KOSIS) 묶음. `tools/make-data.cjs`가 만든다 |
| `src/bm.js` | 문서 06 비즈니스 모델 원형(BM01·02·04·08)과 회사별 설명 |
| `src/model.js` | 기본 추세·바꾸기·계산·효과·리포트·저장 형식 검사. 화면 없는 순수 함수(Node·브라우저 공용) |
| `src/app.js` | 화면(시작·기업·바꿀 곳·배수·결과·리포트·저장)과 차트 |
| `src/trend.css`, `src/index.html` | S1 스타일 위에 더한 모양과 개발용 틀 |
| `build.cjs` | S1 `model.js`·`style.css`와 위 파일을 합쳐 `finote-trend.html`을 만든다 |
| `tools/make-data.cjs` | `src/data.js` 다시 만들기(키가 들어 있는 입력 파일은 거부) |

## 고친 뒤 할 일

```sh
node trend/build.cjs
node --test tests/trend.test.cjs tests/trend-ui.test.cjs
node tests/finance.test.cjs
```

자료를 새로 받았으면 `node trend/tools/make-data.cjs <public-data.js 경로>`로 `src/data.js`를 다시 만든 뒤 빌드한다. 공개 배포나 자료 재배포 전에는 ECOS·KOSIS 이용 조건을 다시 확인한다.
