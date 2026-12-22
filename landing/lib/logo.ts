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

// 종목코드로는 안 나오고 홈페이지 주소(OpenDART 기업개황의 주소)로 물어야 나오는 회사.
const DOMAIN: Record<string, string> = {
  "048470": "daedongsteel.co.kr", // 대동스틸,
  "475560": "theborn.co.kr", // 더본코리아,
  "403850": "pinkfongcompany.com", // 더핑크퐁컴퍼니,
  "005160": "dkis.co.kr", // 동국산업,
  "111380": "dong-in.com", // 동인기연,
  "012860": "mobaseelec.com", // 모베이스전자,
  "267790": "getbarrel.com", // 배럴,
  "419540": "bistos.co.kr", // 비스토스,
  "065570": "samyungenc.com", // 삼영이엔씨,
  "032750": "samjin.com", // 삼진,
  "357550": "sukgyung.com", // 석경에이티,
  "148150": "sghitech.co.kr", // 세경하이테크,
  "471820": "cellromax.kr", // 셀로맥스사이언스,
  "050960": "soosanint.co.kr", // 수산아이앤티,
  "094840": "supremahq.com", // 슈프리마에이치큐,
  "415380": "studiosamick.com", // 스튜디오삼익,
  "429270": "sigetronics.com", // 시지트로닉스,
  "413630": "cpsystem.co.kr", // 씨피시스템,
  "102950": "i-aha.com", // 아하,
  "397810": "adforus.co.kr", // 애드포러스,
  "038680": "snetsystems.co.kr", // 에스넷,
  "098660": "thesto.kr", // 에스티오,
  "163280": "airrane.com", // 에어레인,
  "072990": "hct.co.kr", // 에이치시티,
  "239610": "hlscience.com", // 에이치엘사이언스,
  "448280": "ecoeye.com", // 에코아이,
  "092870": "exicon.co.kr", // 엑시콘,
  "317870": "envioneer.com", // 엔바이오니아,
  "342870": "oa-world.com", // 오아,
  "018620": "woogenebng.com", // 우진비앤지,
  "348350": "withtech.co.kr", // 위드텍,
  "011320": "unick.co.kr", // 유니크,
  "083470": "emni.co.kr", // 이엠앤아이,
  "040420": "gojls.com", // 정상제이엘에스,
  "080220": "jeju-semi.com", // 제주반도체,
  "337930": "xexymixcorp.com", // 젝시믹스,
  "311320": "goelement.co.kr", // 지오엘리먼트,
  "050110": "cammsys.net", // 캠시스,
  "089010": "chemtronics.co.kr", // 켐트로닉스,
  "222040": "cosmaxnbt.com", // 코스맥스엔비티,
  "015710": "kocom.com", // 코콤,
  "045340": "tsb.co.kr", // 토탈소프트,
  "057680": "tscientific.co.kr", // 티사이언티픽,
  "217590": "tmccable.com", // 티엠씨,
  "104480": "tkchemi.co.kr", // 티케이케미칼,
  "189690": "forcs.com", // 포시에스,
  "445180": "purit.co.kr", // 퓨릿,
  "303360": "protia.co.kr", // 프로티아,
  "051380": "pcdirect.co.kr", // 피씨디렉트,
  "452450": "piegroup.co.kr", // 피아이이,
  "031980": "pskholding.com", // 피에스케이홀딩스,
  "161580": "philoptics.com", // 필옵틱스,
  "039740": "kies.co.kr", // 한국정보공학,
  "114810": "hansoliones.com", // 한솔아이원스,
  "036640": "hrssilicone.com", // HRS,
  "122450": "kxgroup.co.kr", // KX,
  "048770": "tpcpage.com", // TPC로보틱스,
  "051390": "ywtc.com", // YW
};

export const logoUrl = (code: string) => {
  if (!logosOn || !/^[0-9A-Z]{6}$/.test(code)) return undefined;
  const path = DOMAIN[code] ?? (WRONG.has(code) ? undefined : `ticker/${code}.${KOSDAQ.has(code) ? "KQ" : "KS"}`);
  return path && `https://img.logo.dev/${path}?token=${encodeURIComponent(key)}&size=48&retina=true&format=webp&fallback=404`;
};
