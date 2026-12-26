// 회사 로고는 Logo.dev에서 종목코드로 불러온다. 로고 파일은 저장소에 두지 않는다.
// 키는 화면에 넣어도 되는 공개용(pk_)만 쓴다. 비밀 키(sk_)를 잘못 넣으면 쓰지 않는다.
const key = process.env.NEXT_PUBLIC_LOGO_DEV_KEY ?? "";
export const logosOn = process.env.NEXT_PUBLIC_NARU_INVITE_BETA !== "1" && key.startsWith("pk_");

// 첫 글자로 표시한다. 새 로고는 기업의 공식 로고와 대조한 뒤 목록에서 뺀다.
const INITIAL_ONLY = new Set([
  // 사진·그룹 로고·구형 또는 식별이 어려운 이미지 (금호석유화학, 이건산업, 휴비스, 티사이언티픽, 삼양식품, 크래프톤)
  "011780", "008250", "079980", "057680", "003230", "259960",
  // 종목코드 조회 404, 회사명·도메인으로도 대체 로고가 확인되지 않은 기업
  "003160", "013720", "021650", "023000", "024060",
  "039240", "050120", "065130", "075180", "088910",
  "099220", "105330", "110790", "115570", "123010",
  "125020", "194700", "198440", "267290", "323350",
  "376290", "420570", "424980", "475430", "479960",
]);

// 대부분은 .KS(코스피)로 물어도 코스닥 회사까지 찾아 준다. 아래 회사는 .KQ(코스닥)로 물어야 나온다.
// 더즌, 비트컴퓨터, 선광, 엘오티베큠
const KOSDAQ = new Set(["462860", "032850", "003100", "083310"]);

// 종목코드로는 안 나오거나 틀려서 홈페이지 주소(일부는 회사 이름)로 묻는 회사.
const DOMAIN: Record<string, string> = {
  "006400": "samsungsdi.co.kr", // 삼성SDI
  "012280": "yeonghwa.co.kr", // 영화금속
  "036580": "farmsco.com", // 팜스코
  "273640": "goodymt.com", // 와이엠텍
  "429270": "sigetronics.com", // 시지트로닉스
  "003490": "koreanair.co.kr", // 대한항공
  "048870": "synergyinno.com", // 시너지이노베이션
  "453860": "astech.co.kr", // 에이에스텍
  "006910": "bosungpower.com", // 보성파워텍
  "009460": "hcpaper.co.kr", // 한창제지
  "089010": "chemtronics.co.kr", // 켐트로닉스
  "397810": "adforus.com", // 애드포러스
  "009470": "samwha.co.kr", // 삼화전기
  "023530": "lotteshopping.com", // 롯데쇼핑
  "039830": "auroraworld.co.kr", // 오로라
  "059210": "meta-biomed.com", // 메타바이오메드
  "082210": "name/%EC%98%B5%ED%8A%B8%EB%A1%A0%ED%85%8D", // 옵트론텍
  "263770": "u-st.co.kr", // 유에스티
  "474650": "lincsolution.com", // 링크솔루션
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
  "413630": "cpsystem.co.kr", // 씨피시스템,
  "102950": "i-aha.com", // 아하,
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
  "222040": "cosmaxnbt.com", // 코스맥스엔비티,
  "015710": "kocom.com", // 코콤,
  "045340": "tsb.co.kr", // 토탈소프트,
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
  if (!logosOn || INITIAL_ONLY.has(code) || !/^[0-9A-Z]{6}$/.test(code)) return undefined;
  const path = DOMAIN[code] ?? `ticker/${code}.${KOSDAQ.has(code) ? "KQ" : "KS"}`;
  return path && `https://img.logo.dev/${path}?token=${encodeURIComponent(key)}&size=48&retina=true&format=webp&fallback=404`;
};
