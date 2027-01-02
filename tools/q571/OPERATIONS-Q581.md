# 나루 공개 베타 운영 Q5.81

- 참가자 https://naru-ur-analyst.pages.dev/
- 설문 집계 https://naru-survey-admin.naru-analyst-qa.workers.dev/admin/ (Q5.83부터 관리자 전용 비밀번호 사용, ADMIN-Q583.md 참조)
- beta 미리보기의 관리자 화면은 시험용이며 공개 응답이 보이지 않는다.
- 공개 Pages에 D1을 직접 연결하지 않는다. SURVEYS가 공개 경로 없는 naru-survey-live를 호출한다. 두 운영 Worker만 naru-public-survey-v1을 공유한다. 두 곳의 BUILD_REVIEW와 Pages의 BUILD_REVIEW는 assemble.py가 만든 한 버전의 식별자로 일치시킨다. 관리자 BUILD_HASH도 동일하다.
- 접수 상태는 /api/guest/v1 GET의 open으로 확인한다. 30일 경과 시 집계에서 제외한다. 매시 19분 만료 자료 정리, 2시간 동안 정리 확인이 없으면 접수 중단, 분당 30건 및 하루 500건 접수 제한이 있다. 응답 수는 순 방문자 수와 다르다.
- 접수를 중지할 때는 서버의 SURVEY_ENABLED를 0으로 바꾸고 철회 경로를 보존한다. 응답은 보낸 브라우저의 내 분석에서 철회한다. 수합 기록이 남아 있는 동안 사이트 주소를 유지한다.
- 공개 빌드 시 ANALYSIS_ONLY와 PRIVATE, PREVIEW_SHEETS를 사용하지 않는다. NEXT_PUBLIC_NARU_GUEST와 NEXT_PUBLIC_NARU_BETA를 1로 설정하고 CONTACT, EFFECTIVE_DATE, TRANSFER_NOTICE를 현재 개인정보 처리방침과 일치시킨다. 서버 식별 정보와 인증 자료는 저장소에 넣지 않는다.
- 경로 회귀 검사는 LG생활건강 4번째 문항에서 답을 바꾸고 이전으로 이동하며 화면 좌표로 변환한 실선 끝과 배의 가로 50%, 세로 88% 지점 간 거리가 매 프레임 1 CSS px 미만인지 확인한다.
