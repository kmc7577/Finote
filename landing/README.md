# 나루 소개 페이지

Finote(새 이름 나루)를 소개하는 첫 페이지입니다. Next.js와 Tailwind CSS로 만들고, 빌드하면 정적 파일(`out/`)로 나옵니다. 분석 앱(`../dist`)과 계산 코드는 건드리지 않습니다.

## 실행

```sh
npm install
npm run dev      # http://localhost:3000
npm run build    # out/ 폴더에 정적 파일 생성
```

## 배포 위치에 맞추기

| 상황 | 설정 |
| --- | --- |
| 앱과 같은 주소의 하위 폴더(예: `/landing/`)에 올림 | `BASE_PATH=/landing npm run build` |
| 앱 주소가 다름 | `NEXT_PUBLIC_APP_URL=https://앱주소/ npm run build` |

기본값은 소개 페이지가 앱 폴더 안 하위 폴더에 있다고 보고, 앱을 `../`, 간단분석을 `../simple/`로 연결합니다(`lib/links.ts`).

## 내용 원칙

- 화면의 숫자는 가상 회사 예시뿐입니다. 실제 기업 숫자나 근거 없는 이용자 수·별점은 넣지 않습니다.
- 한 주의 가치는 가정에 따른 계산값이며 주가 예측이나 매매 신호로 표현하지 않습니다([AGENTS.md](../AGENTS.md)).
- 예시 계산: 매출 100억 원 × (1 + 답의 눈금), 순이익률 10%, 주식 100만 주, 배수 15배. ‘조금’은 5%, ‘많이’는 10%입니다.
