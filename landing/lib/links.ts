// 소개 페이지에서 앱으로 가는 주소. 배포 위치가 정해지면 NEXT_PUBLIC_APP_URL만 바꾼다.
// 기본값은 소개 페이지가 앱 폴더 안의 하위 폴더(예: /landing/)에 놓인다고 보고 상대 경로를 쓴다.
// 폴더 주소를 index.html로 열어 주지 않는 곳(예: claude.ai 미리보기)에서는
// NEXT_PUBLIC_APP_INDEX=index.html 로 빌드해 파일 이름까지 붙인다.
const base = process.env.NEXT_PUBLIC_APP_URL ?? "../";
const index = process.env.NEXT_PUBLIC_APP_INDEX ?? "";

export const links = {
  app: `${base}${index}`,
  simple: `${base}simple/${index}`,
};
