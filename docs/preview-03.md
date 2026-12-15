# Finote 0.3 통합 프리뷰
 
> 0.3.1 통합본의 시작 화면과 사용법은 [교차 검토 기록](cross-review-031.md)을 참고하세요. 아래는 이전 0.3 기록입니다.

PR #5의 50c54ce에서 출발해 #6~8의 60bf9d9와 #9의 5ca0669를 웹에 통합했다. 검토용 브랜치이며 Sites V2와 별개다.

## 직접 사용하기

`python3 -m http.server 3000 --bind 127.0.0.1 --directory dist` 실행 후 http://127.0.0.1:3000/ 에서 확인한다. dist만 제공한다.

- 홈에서 가상 A사(식품)를 열어 식품 가격을 2% 올린다. 기준 영업이익 130억 원이 142억 원으로, PER 주당가치가 15,000원에서 16,440원으로 변한다. 기업 분석과 학습용 A사는 기존 120억 원 예시를 유지한다.
- 한 장 리포트에서 예상 EPS와 PER을 전문가 모드로 가져간다. 다른 기업의 가정에 기록되지 않는 임시 계산이다. 돌아가면 기존 간단 모드 답을 유지한다.
- 기업 분석에서 간단 모드를 열면 기업명과 선택 연도, 해당 연도의 매출을 가져온다. 사업 분해, 비용, 주식 수 등은 직접 입력한다. 하나의 간단 모드 초안만 보관하므로 다른 기업을 시작하기 전 저장·불러오기에서 JSON을 내려받는다.
- 의견 남기기를 누르면 화면과 크기가 함께 기록된다. 전체 복사로 직접 공유할 수 있다. 기록은 해당 브라우저에만 남는다.

## 데이터와 범위

프리뷰 키는 finote-preview-03과 finote-preview-03-simple이다. 웹과 간단 모드 백업은 각각 복원한다. 기존 V2 저장 키를 자동으로 읽거나 갱신하지 않는다. 공공 자료는 PR #8의 정적 스냅샷이다. DART 실제 응답, 데이터 재배포 권리, 실기기 Safari, 네이티브 설치는 검증 범위에서 제외했다. 공개 배포 전 별도 확인이 필요하다.

## 검증

Node 20 이상에서 각각 실행한다.

```sh
node tests/finance.test.cjs
node tests/backup.test.cjs
node tests/public-data.test.cjs
node tests/simple.test.cjs
node mobile/model.test.cjs
```

화면 테스트에는 위 웹 서버와 Playwright Chromium이 필요하다. 시스템 Chromium을 쓸 경우 CHROMIUM 환경 변수에 경로를 지정한다.

```sh
node tests/simple-ui.test.cjs
node tests/preview-ui.cjs
```

검토를 끝내려면 프리뷰 서버를 중단한다. 원래 사이트에서 별도 복구 작업은 필요 없다.
