"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { logoUrl } from "@/lib/logo";

// 비공개 미리보기에서만 로컬 검수본을 사용한다. 이미지와 키는 저장소에 넣지 않는다.
export const previewSheets = process.env.NEXT_PUBLIC_NARU_PREVIEW_SHEETS==="1";
const slots = [
  "000020", "000080", "000100", "000120", "000270", "000660", "000890", "000990",
  "001060", "001680", "002350", "002390", "002960", "003100", "", "",
  "003490", "003670", "004170", "004370", "004430", "005160", "005180", "005380",
  "005490", "005720", "005930", "006280", "006400", "006910", "", "009070",
  "009150", "009460", "009470", "010130", "011150", "011200", "011210", "011320",
  "", "012280", "012330", "012860", "", "014680", "014830", "015710",
  "015760", "015890", "017670", "018620", "019210", "", "", "023160",
  "023530", "", "025820", "026910", "028260", "030200", "031820", "031980",
  "032350", "032640", "032750", "032850", "033100", "033240", "034020", "034220",
  "035420", "035720", "035900", "036580", "036640", "038680", "", "039740",
  "039830", "040420", "041510", "042700", "044380", "045340", "048470", "048770",
  "048870", "050110", "", "050960", "051380", "051390", "051900", "051910",
  "", "058470", "058820", "059210", "063080", "063160", "", "065570",
  "068270", "069960", "072130", "072990", "", "078520", "079430", "",
  "080220", "082210", "083310", "083470", "", "089010", "089030", "090430",
  "092200", "092870", "094170", "094820", "094840", "098660", "", "101360",
  "102950", "104480", "", "108670", "", "111380", "114810", "",
  "122450", "", "", "128940", "139480", "148150", "161580", "163280",
  "181710", "183190", "185750", "189690", "192820", "", "", "200780",
  "206640", "213500", "214150", "217590", "218410", "222040", "239610", "247540",
  "251270", "253450", "", "263770", "", "267790", "271560", "272450",
  "273640", "298050", "303360", "311320", "317870", "322000", "", "323410",
  "337930", "342870", "348350", "357550", "361610", "", "397810", "403850",
  "413630", "415380", "419540", "", "", "429270", "445180", "448280",
  "452450", "453860", "462860", "471820", "474650", "", "475560", "",
];

function previewMark(code?:string, home = false) {
  const i = code ? slots.indexOf(code) : -1;
  if (i<0) return;
  // 950×595 검수판에서 84×84 그림만 보이게 하고 아래의 검수 번호와 글자는 제외한다.
  return {
    url: `${home ? "." : ".."}/images/company-marks/${Math.floor(i/40)}.png`,
    style: {
      width: 950/84*100+"%", height: 595/84*100+"%", maxWidth: "none",
      left: -(17+i%8*118)/84*100+"%", top: -Math.floor(i%40/8)*119/84*100+"%",
    }
  };
}

/*
  회사 이름 옆의 작은 표시. 이름이 바로 옆에 있어 화면 읽기 프로그램에는 숨긴다.
  첫 글자를 먼저 보여 주고, 로고를 다 받으면 그 위를 덮는다. 로고가 없거나 막히면 첫 글자가 남는다.
  무료 요금제는 한 사람이 1분에 100개까지만 불러올 수 있다. 브라우저의 지연 로딩은 한참 아래까지 미리 받으므로
  화면에 들어온 회사만 직접 골라 불러온다.
*/
export default function CompanyLogo({ code, name, className = "size-10", home = false }: { code?: string; name: string; className?: string; home?: boolean }) {
  const tile = previewSheets ? previewMark(code,home) : undefined;
  const src = previewSheets ? tile?.url : logoUrl(code ?? "");
  const [loaded, setLoaded] = useState<string>();
  const box = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(home && previewSheets);
  // A cached preview sheet can finish before React attaches the load handler.
  const checkImage = useCallback((image: HTMLImageElement | null) => {
    if (image?.complete && image.naturalWidth > 0) setLoaded(src);
  }, [src]);
  useEffect(() => {
    if (!src || seen || !box.current) return;
    const watch = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setSeen(true);
    });
    watch.observe(box.current);
    return () => watch.disconnect();
  }, [src, seen]);
  const shown = src !== undefined && loaded === src;
  return (
    <span
      ref={box}
      aria-hidden="true"
      className={`relative grid shrink-0 place-items-center overflow-hidden rounded-xl font-bold ${shown ? "border border-line bg-paper" : "bg-blue-tint text-blue"} ${className}`}
    >
      {!shown && Array.from(name.trim())[0]}
      {src && seen && (
        // 정적 사이트라 next/image의 변환 서버가 없다.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={checkImage}
          key={src}
          width={tile ? 950 : 40}
          height={tile ? 595 : 40}
          decoding="async"
          alt=""
          src={src}
          style={tile?.style}
          onLoad={() => setLoaded(src)}
          onError={() => setLoaded(undefined)}
          className={`absolute left-0 top-0 size-full object-contain ${shown ? "" : "opacity-0"}`}
        />
      )}
    </span>
  );
}
