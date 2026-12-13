import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// GitHub Pages(저장소 하위 경로)에서도 동작하도록 상대 경로로 빌드한다.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
})
