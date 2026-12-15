# Finote 간단 모드(S1)

명세: [docs/s1-simple-mode.md](../docs/s1-simple-mode.md) · 규칙 버전 `S1-2026-12-15`

기존 V2(`dist/`)와 0.2(PR #5) 파일은 건드리지 않는 별도 화면이다. 사업별 가격·판매량 질문 → 예상 실적 → PER·EV/EBITDA 주당가치 → 한 장 리포트까지 한 바퀴를 돈다.

## 열기

`finote-simple.html` 하나만 있으면 된다. 외부 라이브러리·글꼴·네트워크를 쓰지 않는다. 브라우저 저장은 이 화면 전용 키(`finote-simple-s1`)만 쓰고 기존 기록(`finote-db-v1`)과 섞지 않는다. iPad Safari는 저장 내용을 지울 수 있으므로 ‘저장·불러오기’에서 JSON으로 내보내 둔다(`Finote-*.json`은 `.gitignore` 대상이다).

## 파일

| 파일 | 내용 |
|---|---|
| `src/model.js` | 계산·규칙·저장 형식 검사. 화면 없는 순수 함수(Node·브라우저 공용) |
| `src/app.js` | 화면 7개(시작·기업·질문·배수·결과·리포트·전문가 안내)와 저장·불러오기 |
| `src/style.css`, `src/index.html` | 화면 모양과 틀. `src/index.html`은 개발용으로 바로 열어도 된다 |
| `build.cjs` | 위 네 파일을 합쳐 `finote-simple.html`을 만든다 |
| `finote-simple.html` | 사용자에게 주는 단일 HTML(빌드 결과, 직접 고치지 않는다) |

## 고친 뒤 할 일

```sh
node simple/build.cjs                 # 단일 HTML 다시 만들기
node --test tests/simple.test.cjs     # 9장 인수 테스트 T0~T12와 보조 검사
node --test tests/simple-ui.test.cjs  # 화면 테스트(Playwright가 있을 때만, 없으면 건너뜀)
node tests/finance.test.cjs           # 기존 V2 검산
```

`tests/simple.test.cjs`는 단일 HTML에 최신 `src/` 코드가 들어 있는지도 확인하므로, `src/`를 고치고 빌드를 빼먹으면 실패한다.
