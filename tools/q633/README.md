# 나루 Q6.27~Q6.33 검증과 인수인계

Q6.26 `3bfb2c5`에서 분기한 검토본이다. 공개 베타, 실제 설문 서버와 수집 예약에는 변경이 없다. 계정과 리포트 공유는 [기존 검토](../q626/sharing.md)대로 별도로 남겨 두었다.

|단계|적용한 내용|유의할 점|
|---|---|---|
|6.27|기준 소스, 카탈로그, 기존 계산과 저장본 보존|새 입력은 별도 식별자를 쓴다.|
|6.28|[기업별 자료 검토](../q628/README.md), 123문항 중 두 통신사의 감소 응답 4개 보정|회선 수와 사람 수가 완전히 일치하지 않는다. 남은 121문항은 관측한 방향과 가정한 방향을 구별한다.|
|6.29|[질문·도움말 100건](../q629/README.md) 수정|실제 응답자에게 새 용어를 배우게 하지 않도록 제품, 거래 상대, 가격이나 수량의 단위를 분명히 했다.|
|6.30|답 바꾸기에서 직전 결과, 수정 결과와 차이를 바로 비교하고 바로 되돌린다. 선택하지 않은 답을 반영한 기준과 구별한다.|네트워크 오류가 나면 다시 시도할 수 있다. 기업 소개용 보조 자료가 늦어도 질문은 진행할 수 있다.|
|6.31|[리포트](../q631/README.md)에 내 핵심 가정과 금액, 사업별 효과, 다음에 확인할 내용을 연결했다.|영업이익 금액과 한 주 가치, 실적과 비교기업의 효과를 따로 읽는다.|
|6.32|[갱신 후보 자동 대조](../q632/README.md)|승인 전 사이트에 적용하지 않는다.|
|6.33|새 버전과 과거 버전의 계산·문구·설문·보고서 대조|운영 전에는 새 설문 목록과 웹이 동일 빌드인지 재확인한다.|

## 실제 적용 경로

[엔진 빌드](../../landing/scripts/build-engine.mjs)에서 Q6.26 직후 [통합 모듈](../../landing/scripts/q633.mjs)을 한 번 호출한다. 회사별로 기존 문항의 ID와 순서를 유지하고, 바뀐 문구와 보정만 기존 버전 정보와 묶어 새 버전을 만든다. [카탈로그](../../landing/lib/product-catalog.ts)는 이전 분석의 자료 파일을 그대로 찾아간다. 비교기업 문구가 독립적으로 바뀐 경우에는 기존 설문 버전 규칙도 적용한다.

기존 검증된 정적 엔진에서 재현할 때는 Q6.26의 engine 폴더를 별도 빌드에 복사한다. 아래 ENGINE은 복사한 폴더, PREVIOUS는 원본, OUT은 비공개 검증 폴더다. 이번에는 이 방법을 썼다. 원자료를 전부 수집하거나 비공개 원본부터 prebuild를 재수행하지 않았다. 새 입력 파일을 생성한 후 Next.js 빌드, 타입 검사, 변경 컴포넌트와 라이브러리 린트, 정적 엔진 바이트 대조를 수행했다. 운영 설문을 끄고 기기 안에서 시험하는 개인 미리보기다.

```sh
export NARU_Q532_ENGINE="$ENGINE" NARU_Q626_EXPORT="$ENGINE" NARU_Q633_EXPORT="$ENGINE" NEXT_PUBLIC_NARU_BETA=1
node tools/q633/prepare.mjs "$ENGINE"
node --test tests/*.test.cjs
node --test tools/q571/*.test.mjs
node scripts/finote-qa-all.cjs
node scripts/naru-explanation-audit.cjs "$ENGINE" > "$OUT/explanations.json"
node tools/q626/arithmetic.cjs "$ENGINE" "$PREVIOUS" "$OUT/math"
node tools/q626/switch.cjs "$ENGINE" > "$OUT/switch.json"
node tools/q622/check-peers.cjs "$ENGINE"
node tools/q623/report.test.cjs
node tools/q631/report.test.cjs
node tools/q618/pdf-stream.cjs | python -B tools/q618/pdf-check.py "$OUT/regular"
python -c 'import csv,json; print(json.dumps({r["문항"]:{"증가":4,"감소":0}[r["방향"]] for r in csv.DictReader(open("tools/q621/decisions.csv",encoding="utf-8-sig"))}))' > "$OUT/directions.json"
NARU_Q626_DIRECTIONS="$OUT/directions.json" node tools/q618/pdf-stream.cjs | python -B tools/q618/pdf-check.py "$OUT/directions"
```

이전 검사의 비교 기준은 q626-catalog.json에 고정했다. 기존 파일의 이름에 새 입력을 덮어쓰지 않는다. prepare의 `--write-index`는 문구와 자료가 의도적으로 변경되어 확인한 뒤에만 사용한다. 기본 실행에서는 파일이 없을 때만 새 입력을 생성하고, 이미 존재하는 계산 입력과 체크인한 카탈로그·설문 버전·주의사항 연결은 일치 여부만 확인한다.

## 기기와 설문 검사

격리된 Chromium에서 127.0.0.1:3000/q633/ 경로를 사용한다. [설문 목록 빌더](../q557/catalog.mjs)의 make로 이전과 새로 빌드한 두 목록을 생성한 다음 실행한다.

```sh
python -B tools/q618/interaction.py --q633
python -B tools/q633/anchor.py
python -B tools/q633/loading.py
python -B tools/q633/survey.py "$OLD_SURVEY" "$NEW_SURVEY"
```

답변 수정 전후의 선택 칸 위치와 되돌리기 접근성을 별도로 측정한다. 이 결과는 화면 전체가 전혀 움직이지 않는다는 뜻이 아니다. 로컬 설문 시험은 메모리 DB에 합성 응답을 넣고, 로컬 시험 시계만 한 분씩 넘겨 속도 제한과 유효기간을 구분한다. 응답 저장, 재전송, 오래된 질문 버전 거절, 관리자 집계 및 30일 만료를 대조한다. 실사용자 검증과 통계적 예측력 검증은 별도다.

## 공개 베타 통합 시 기존 저장본 보호

Q6.33 이후 공개 패키지에 이전 분석을 포함할 때는 `python -B tools/q571/assemble.py "$PACK" "$SITE" production "$PRIOR_SITE_JSON"`으로 직전 운영 배포의 검증된 파일 목록을 지정한다. 현재 200개사 파일과 이전 운영 파일만 허용한다. 기존 파일은 바이트 단위로 일치해야 한다. 새 설문은 현재 200개사 목록만 사용한다. 홈 연습용 오리온 focus 입력은 사전 렌더링에만 사용하고 공개 패키지에 넣지 않는다. 검수용 이미지 모음도 제외한다. 웹, 설문, 관리자 번들은 동일한 검토 식별자로 배포한다.
