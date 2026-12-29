import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// A separate bundle keeps the main site's public files, chunks and offline
// cache out of the table, even when both sites are built in the same job.
export default defineConfig({
  root: 'mahjong',
  base: '/mahjong/',
  publicDir: false,
  plugins: [react()],
  build: {
    outDir: '../dist/mahjong', emptyOutDir: true,
    rolldownOptions:{output:{codeSplitting:{groups:[
      {name:'geometry',test:/three[\\/]build[\\/]three\.core\.js/},
    ]}}},
  },
})
