"use client";
import { useEffect, useRef, useState } from "react";
import { logoUrl } from "@/lib/logo";

/*
  회사 이름 옆의 작은 표시. 이름이 바로 옆에 있어 화면 읽기 프로그램에는 숨긴다.
  첫 글자를 먼저 보여 주고, 로고를 다 받으면 그 위를 덮는다. 로고가 없거나 막히면 첫 글자가 남는다.
  무료 요금제는 한 사람이 1분에 100개까지만 불러올 수 있다. 브라우저의 지연 로딩은 한참 아래까지 미리 받으므로
  화면에 들어온 회사만 직접 골라 불러온다.
*/
export default function CompanyLogo({ code, name, className = "size-10" }: { code?: string; name: string; className?: string }) {
  const src = logoUrl(code ?? "");
  const [loaded, setLoaded] = useState<string>();
  const box = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);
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
          key={src}
          decoding="async"
          alt=""
          src={src}
          onLoad={() => setLoaded(src)}
          onError={() => setLoaded(undefined)}
          className={`absolute inset-0 size-full object-contain ${shown ? "" : "opacity-0"}`}
        />
      )}
    </span>
  );
}
