import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    // 기존 앱에서 빌드 때 복사하는 계산 엔진 (저장소에 넣지 않음)
    "public/engine/**",
    "q30/runtime/**", // #44 원본 스크립트
    "q30/bootstrap.js",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
