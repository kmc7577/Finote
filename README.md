# Finote

**비공개 통합 시안 0.2** · [앱 실행](mobile/README.md) · [기능 범위와 검증 방법](docs/integration.md) · 웹은 dist 폴더에서 실행합니다.

기업 실적을 비교하고, 영업이익이 달라진 이유와 주당가치 가정을 기록하는 개인용 웹 앱입니다.

## iPad에서 협업하기

1. **기획**  워크에서 [기능 기획서](https://docs.google.com/document/d/1ql0d71D6CFYYVe06rxo_juNFVdZPTmYxpl_WuR7qHSo/edit)의 기능 번호와 수정 버전을 정합니다. [기획 검토 의견](https://docs.google.com/document/d/1DeQqXxFafJ-CUpzCspdMCMcxR_z8DERaqoLJY6-u63g/edit)을 참고해 구현 범위를 확정합니다.
2. **개발**  Codex 또는 Claude Code 한쪽에 해당 기능의 브랜치와 PR 작성을 요청합니다. 다른 쪽에는 PR 번호를 알려주고 독립 검토를 요청합니다. [공동 개발 규칙과 요청 예시](CONTRIBUTING.md)를 참고하세요.
3. **확인**  [열린 PR](https://github.com/kmc7577/Finote/pulls)에서 결과를 확인합니다. GitHub 변경은 기존 Sites 앱에 자동 반영되지 않습니다.

## V2 기준과 복구

- [원본 백업 커밋](https://github.com/kmc7577/Finote/commit/fb83491d33f9857174d2c9fe8d5e1c7bf3c689de) · [소스 분석과 검증 결과](docs/v2.md)
- 앱 하단 **백업 및 복원 → 백업 파일 저장**으로 기업과 노트를 따로 보관하세요. 브라우저에 저장된 개인 기록은 GitHub 소스에 포함되지 않습니다. 복원하면 현재 기록이 교체됩니다.
- 문장 입력에서 ‘8천원’은 8원으로 계산될 수 있습니다. 수정 전까지 숫자 입력란에 8000을 입력하고 예상 EPS와 PER을 확인하세요.

## 로컬 실행

별도 패키지 설치나 API 키가 필요 없습니다. 정적 파일만 localhost로 제공합니다.

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

브라우저에서 http://127.0.0.1:8000 을 엽니다. 최신 공시 자료(`dist/data/latest-data.js`)는 `DART_API_KEY`가 있을 때 `node scripts/collect-latest.cjs`로 갱신합니다. 자동 갱신과 2026년 추정 기준은 [docs/latest-data.md](docs/latest-data.md)에, 한국은행 ECOS 자료를 화면에 쓰는 방식은 [docs/ecos-use.md](docs/ecos-use.md)에 있습니다. 기본 검산은 Node.js 20 이상에서 `node tests/finance.test.cjs`로 실행합니다.
