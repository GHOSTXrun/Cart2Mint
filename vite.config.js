import { readFileSync } from 'node:fs';
import { defineConfig, loadEnv } from 'vite';
import { detailSlug } from './cartridges/catalog.js';
import modelPreview from './genesis/vite.config.js';

export default defineConfig({
  plugins: [{
    name: 'cartridge-site-header',
    transformIndexHtml: {
      order: 'pre',
      handler(html, { path }) {
        if (process.env.VERCEL_ENV === 'production' && !path.startsWith('/launch/')) {
          html = html.replace(/\s*<meta name="robots" content="noindex,nofollow">/, '');
        }
        return html.replace(/<!-- site-header(?::(library|docs))? -->/, (_, page) => {
          const header = readFileSync(new URL('./shared/site-header.html', import.meta.url), 'utf8');
          if (!page) return header;
          return header.replace('href="/' + page + '/"', 'href="/' + page + '/" aria-current="page"');
        });
      },
    },
  }, {
    name: 'cartridge-release-api',
    async configureServer(server) {
      const [{ createApi, isApiPath }, { getSettings }] = await Promise.all([
        import('./server/api.js'), import('./server/settings.js'),
      ]);
      const env = loadEnv(server.config.mode, server.config.envDir, 'CARTRIDGE_');
      const api = await createApi(getSettings({ ...env, ...process.env }, server.config.root));
      server.middlewares.use((req, res, next) => {
        if (isApiPath(req.url)) return api.handler(req, res);
        const url = new URL(req.url, 'http://localhost');
        if ((req.method === 'GET' || req.method === 'HEAD') && detailSlug(url.pathname)) {
          req.url = '/cartridge/index.html' + url.search;
        }
        next();
      });
      server.httpServer?.once('close', api.close);
    },
  }],
  publicDir: 'genesis/public',
  build: {
    outDir: 'dist-home',
    rollupOptions: {
      input: {
        home: 'index.html', genesis: 'genesis/index.html', arcade: 'arcade/index.html', studio: 'studio/index.html',
        launch: 'launch/index.html', launchSuccess: 'launch/success/index.html', cartridge: 'cartridge/index.html',
        library: 'library/index.html', docs: 'docs/index.html',
      },
      output: modelPreview.build.rollupOptions.output,
    },
  },
});
