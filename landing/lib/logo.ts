// 회사 로고는 Logo.dev에서 종목코드로 불러온다. 로고 파일은 저장소에 두지 않는다.
// 키는 화면에 넣어도 되는 공개용(pk_)만 쓴다. 비밀 키(sk_)를 잘못 넣으면 쓰지 않는다.
const key = process.env.NEXT_PUBLIC_LOGO_DEV_KEY ?? "";
export const logosOn = key.startsWith("pk_");

export const logoUrl = (code: string) =>
  logosOn && /^[0-9A-Z]{6}$/.test(code)
    ? `https://img.logo.dev/ticker/${code}.KS?token=${encodeURIComponent(key)}&size=48&retina=true&format=webp&fallback=404`
    : undefined;
