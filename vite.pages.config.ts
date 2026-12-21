import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig, Plugin } from 'vite';

function githubPagesAssetsPlugin(): Plugin {
  return {
    name: 'github-pages-assets',
    closeBundle() {
      const outDir = path.resolve(__dirname, 'docs');
      const portalHtml = path.join(outDir, 'portal.html');
      const indexHtml = path.join(outDir, 'index.html');

      if (fs.existsSync(portalHtml)) {
        fs.renameSync(portalHtml, indexHtml);
      }

      // Copia exclusivamente os arquivos públicos permitidos ao cliente (sem expor dados internos de /public)
      const allowedPublicFiles = [
        'logo.png',
        'Modelo_Aviso_de_Advertencia.docx',
        'Modelo_Aviso_de_Advertencia.pdf',
      ];

      for (const file of allowedPublicFiles) {
        const src = path.resolve(__dirname, 'public', file);
        const dest = path.join(outDir, file);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, dest);
        }
      }

      // Garante que o GitHub Pages não processe os assets via Jekyll
      fs.writeFileSync(path.join(outDir, '.nojekyll'), '');
    },
  };
}

export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [react(), tailwindcss(), githubPagesAssetsPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  build: {
    outDir: 'docs',
    emptyOutDir: true,
    rollupOptions: {
      input: path.resolve(__dirname, 'portal.html'),
    },
  },
});
