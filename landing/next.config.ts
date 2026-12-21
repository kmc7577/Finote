import type { NextConfig } from "next";

// 정적 파일로 내보낸다(out/). 지금 Finote 앱처럼 어느 정적 호스팅에도 올릴 수 있다.
// Cache Components와 Partial Prefetching은 정적 내보내기에서 지원되지 않아 끈다.
// 앱과 같은 주소의 하위 폴더(예: /landing)에 올리면 BASE_PATH=/landing 으로 빌드한다.
const nextConfig: NextConfig = {
  output: "export",
  basePath: process.env.BASE_PATH || undefined,
  trailingSlash: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
