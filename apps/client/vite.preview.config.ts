import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// 개발용 미리보기: 화면을 브라우저에서 가짜 API와 견본으로 연다(http://127.0.0.1:5199/?scn=good).
// 개발 도구라 이 기기 안에서만 열고, 배포 빌드(electron-vite build)는 이 설정을 쓰지 않는다.
export default defineConfig({
  root: "src/renderer",
  plugins: [react()],
  server: { host: "127.0.0.1", port: 5199, strictPort: true },
});
