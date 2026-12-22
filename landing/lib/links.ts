// 사이트 안의 주소. 정적 파일로 어디에 올려도 열리도록 상대 경로를 쓴다.
// 폴더 주소를 index.html로 열어 주지 않는 곳(예: claude.ai 미리보기)에서는
// NEXT_PUBLIC_APP_INDEX=index.html 로 빌드해 파일 이름까지 붙인다.
const index = process.env.NEXT_PUBLIC_APP_INDEX ?? "";

// 소개 페이지(사이트 뿌리)에서 보는 주소
export const links = {
  analyze: `./analyze/${index}`,
  company: (id: string) => `./analyze/${index}#${id}`,
};

// 분석 화면(/analyze/)에서 보는 주소
export const fromAnalyze = {
  home: `../${index}`,
};
