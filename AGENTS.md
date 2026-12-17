# Codex 작업 지침

먼저 [공동 개발 규칙](CONTRIBUTING.md)과 [V2 분석](docs/v2.md)을 읽는다.
요청이 검토라면 검토 대상 커밋을 기준으로 결과를 독립 검산하고, 변경 없이 한국어로 보고한다.
구현 시에는 요청 범위만 별도 브랜치에 작성하고 `node tests/finance.test.cjs`를 실행한다.
사용자 승인 없이 병합하거나 배포하지 않는다. 원본과 사용자 기록을 보호한다.

기획·코드·PR 리뷰와 수정 후 재검토마다 [두 관점 검토](CONTRIBUTING.md#dual-review)를 따른다. [금융 초보자](.agents/skills/finote-beginner-review/SKILL.md)와 [금융 전문가](.agents/skills/finote-expert-review/SKILL.md) 지침을 모두 읽고 순서대로 수행한다. 한쪽이라도 빠지면 검토 미완료로 보고한다.
