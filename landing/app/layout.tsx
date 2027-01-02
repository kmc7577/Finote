import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_KR } from "next/font/google";
import "./globals.css";

// 제목, 질문, 숫자를 모두 이 고딕체 하나로 쓰고 굵기와 크기로만 구분한다.
// 빌드할 때 글꼴 파일을 받아 함께 내보낸다. 방문자 브라우저는 구글 서버에 따로 접속하지 않는다.
const plex = IBM_Plex_Sans_KR({
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  ...(process.env.NEXT_PUBLIC_NARU_BETA==="1"?{robots:{index:false,follow:false}}:{}),
  title: "나루 · 내 생각으로 시작하는 기업분석",
  description:
    "‘이 회사 잘될 것 같은데?’라는 생각을 일상어 질문으로 답하면, 그 답이 예상 실적과 한 주의 가치를 얼마나, 왜 바꾸는지 보여 주는 기업분석 노트.",
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  colorScheme: "light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" suppressHydrationWarning className={`${plex.variable} antialiased`}>
      <body className="min-h-dvh font-sans">{children}</body>
    </html>
  );
}
