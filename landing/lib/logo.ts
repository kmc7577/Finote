// 회사 로고는 Logo.dev에서 종목코드로 불러온다. 로고 파일은 저장소에 두지 않는다.
// 키는 화면에 넣어도 되는 공개용(pk_)만 쓴다. 비밀 키(sk_)를 잘못 넣으면 쓰지 않는다.
const key = process.env.NEXT_PUBLIC_LOGO_DEV_KEY ?? "";
export const logosOn = key.startsWith("pk_");

// Logo.dev가 엉뚱한 그림을 주거나 그 회사 로고인지 확인하지 못한 회사. 첫 글자로 보여 준다. (2026-12-22 확인)
// 금호석유화학, 이건산업, 오로라, 켐트로닉스, 링크솔루션
const WRONG = new Set(["011780", "008250", "039830", "089010", "474650"]);

// 대부분은 .KS(코스피)로 물어도 코스닥 회사까지 찾아 준다. 아래 회사는 .KQ(코스닥)로 물어야 나온다.
// 더즌, 비트컴퓨터, 선광, 엘오티베큠
const KOSDAQ = new Set(["462860", "032850", "003100", "083310"]);

export const logoUrl = (code: string) =>
  logosOn && /^[0-9A-Z]{6}$/.test(code) && !WRONG.has(code)
    ? `https://img.logo.dev/ticker/${code}.${KOSDAQ.has(code) ? "KQ" : "KS"}?token=${encodeURIComponent(key)}&size=48&retina=true&format=webp&fallback=404`
    : undefined;
