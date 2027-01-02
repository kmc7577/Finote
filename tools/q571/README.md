# 나루 Q5.71 · Cloudflare Pages 베타 준비

## 비공개 상태

Pages 프로젝트 naru-ur-analyst의 beta 미리보기만 사용한다. 실서비스 배포와 저장소 자동 연동은 꺼 두었다. 기존 비공개 Worker와 DB를 재사용하지 않는다. 운영자는 등록된 메일로 일회용 인증번호를 받아 아래 두 주소를 같은 브라우저에서 연다.

- 분석 https://beta.naru-ur-analyst.pages.dev/analyze/
- 통계 https://beta.naru-ur-analyst.pages.dev/admin/

미리보기 전체에 Cloudflare Access 소유자 전용 정책을 적용한다. 매 요청에서 허용한 주소와 서명, 발급자, 대상, 소유자 이메일을 다시 확인한다. 버전별 주소는 로그인 후에도 앱에서 거부한다. 모든 경로를 Worker로 보내며 실행 한도 초과 시 정적 파일을 그대로 내보내지 않는다.

비공개 환경의 Pages 변수는 STAGE=private200, PUBLIC_ORIGIN은 위 beta 호스트의 HTTPS 원본, RELEASE=reviewed, SURVEY_ENABLED=1이다. ACCESS_TEAM, ACCESS_AUD, ACCESS_EMAIL은 환경 설정에서만 관리한다. DB는 시험용 D1 전용이다. 외부 경로가 없는 maintenance.mjs를 같은 DB에 연결하고 매시 7분에 만료 자료를 정리하도록 등록했다. 정리 확인 시각이 2시간 이상 지나면 새 응답을 차단한다. 응답은 30일 후 집계에서 빠지고 다음 정리 시 제거된다. 철회 시 응답 내용을 비우고 재전송 방지용 해시만 최대 하루 남는다.

## 재현

Node 24, Python 3, esbuild와 Q5.69 검증 입력이 필요하다. 새 경로를 사용한다. NARU_Q569_INPUTS는 기존 출처 검토 자료의 상위 폴더다. 개발자용 예시 구성은 서비스에 그대로 사용하지 않는다.

```sh
T=$(mktemp -d)
export NEXT_PUBLIC_NARU_GUEST=1 NEXT_PUBLIC_NARU_BETA=1 NEXT_PUBLIC_NARU_PRIVATE=1
: "${NEXT_PUBLIC_NARU_CONTACT:?운영 문의 주소 필요}" "${NARU_Q569_INPUTS:?자료 경로 필요}"
(cd landing && npm run build)
python3 -B tools/q569/prepare.py "$T/private" --pages-private
python3 -B tools/q571/assemble.py "$T/private" "$T/verified" preview
node --test --test-isolation=none tools/q557/retention.test.mjs tools/q566/*.test.mjs tools/q571/pages.test.mjs
```

공개 후보는 별도 깨끗한 작업 트리에서 NEXT_PUBLIC_NARU_PRIVATE를 해제하고 다시 빌드한다. 아래는 오프라인 준비 명령이다. 마지막 검사는 고지 확정 전의 후보가 실제 접수를 막는지 시험한다.

```sh
python3 -B tools/q569/prepare.py "$T/pack"
python3 -B tools/q571/assemble.py "$T/pack" "$T/candidate" production
python3 -B tools/q571/backends.py "$T/pack" "$T/candidate" "$T/services"
node tools/q571/check-bundles.mjs "$T/verified" "$T/candidate" "$T/services"
```

## 외부 참가자를 받기 전

1. Q5.69의 자료 재이용 검토와 실제 국외 처리 안내를 마치고 시행일을 확정한다. 미확정 후보는 서버에서 설문을 열 수 없다. 변경한 질문과 자료는 새로 검증한다. 소유자 본인 인증과 명시적인 공개 승인을 확인한다.
2. 방문자는 naru-ur-analyst.pages.dev에서 로그인 없이 분석하도록 준비했다. STAGE=public-pages이고 DB를 연결하지 않는다. 관리자 페이지와 API에 접근할 수 없다. 설문만 SURVEYS 서비스 바인딩으로 전달한다. 외부 요청 쿠키, IP 헤더와 인증 정보는 넘기지 않는다. Cloudflare 자체의 접속 정보 처리는 별도 고지한다.
3. 운영용 설문 Worker는 STAGE=pages-feedback, 공개 경로 없음, 방문자와 같은 PUBLIC_ORIGIN이다. 전용 운영 D1, BUDGET과 정리 일정을 사용한다. 관리자는 별도 workers.dev 호스트에서 STAGE=guest200, HOST_ROLE=admin과 해당 호스트 PUBLIC_ORIGIN을 사용하고 전체 경로에 Access를 적용한다. 관리자와 설문 Worker에는 같은 운영 DB와 운영자 Access 설정 세 개를 연결한다. 정적 파일 바인딩은 두 Worker 모두 사용하지 않는다.
4. 세 구성 모두 검토한 후보의 식별자를 BUILD_REVIEW에 지정한다. 관리자 BUILD_HASH와 일치해야 한다. RELEASE, SURVEY_ENABLED도 일치시킨다. 공개 승인이 나기 전 예시 구성은 closed 상태다. 정지할 때는 주소와 바인딩을 보존하고 withdraw-only 상태로 철회를 지원한다. 다른 주소의 분석 기록과 철회 키는 자동 이전되지 않는다.
5. 운영 주소에서 접속 차단, 설문 동의·재시도·철회, 관리자 집계, 예약 정리 및 계정 전체의 무료 사용량을 재확인한다. 정적 요청도 Worker를 거친다. [Pages 미리보기](https://developers.cloudflare.com/pages/configuration/preview-deployments/)와 [Workers 사용량](https://developers.cloudflare.com/workers/platform/pricing/)을 참고한다.
