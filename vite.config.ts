import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';

// The storefront reads its catalogue from Supabase at runtime, so a build
// without these two values still succeeds and then renders a shop with no
// products, no prices and no images. Fail the build instead.
const REQUIRED_CATALOGUE_ENV = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'] as const;

function looksLikeServiceKey(key: string): boolean {
  if (!key) return false;
  if (key.startsWith('sb_secret_')) return true;
  const parts = key.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return payload?.role === 'service_role';
  } catch {
    return false;
  }
}

function requireCatalogueEnv(env: Record<string, string>): Plugin {
  return {
    name: 'require-catalogue-env',
    apply: 'build',
    configResolved() {
      if (process.env.ALLOW_EMPTY_CATALOGUE === '1') {
        console.warn('[catalogue-env] ALLOW_EMPTY_CATALOGUE=1 — building without a catalogue check.');
        return;
      }
      const missing = REQUIRED_CATALOGUE_ENV.filter((name) => !(env[name] || '').trim());
      if (missing.length > 0) {
        throw new Error(
          `[catalogue-env] ${missing.join(' and ')} ${missing.length === 1 ? 'is' : 'are'} missing.\n` +
            'Without them the shop builds fine and then shows no products, no prices and no images.\n' +
            'Local builds: put the public project URL and the publishable (anon) key in .env.local.\n' +
            'Deployed builds: set them in the platform environment settings.\n' +
            'Never use the service-role key here — it is server-only and must not ship in the browser bundle.\n' +
            'Set ALLOW_EMPTY_CATALOGUE=1 only for a build you deliberately want without a catalogue.',
        );
      }
      if (looksLikeServiceKey(env.VITE_SUPABASE_ANON_KEY || '')) {
        throw new Error(
          '[catalogue-env] VITE_SUPABASE_ANON_KEY looks like a service-role key. ' +
            'Everything prefixed with VITE_ ships to the browser, so that would hand out full database access. ' +
            'Use the publishable (anon) key instead.',
        );
      }
      if (!/^https?:\/\//.test((env.VITE_SUPABASE_URL || '').trim())) {
        throw new Error('[catalogue-env] VITE_SUPABASE_URL must be the full project URL, e.g. https://<project>.supabase.co');
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react(), tailwindcss(), requireCatalogueEnv(env)],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./', import.meta.url)),
      },
      dedupe: ['react', 'react-dom'],
    },
    optimizeDeps: {
      include: ['react', 'react-dom'],
    },
    build: {
      cssCodeSplit: true,
      minify: 'esbuild',
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            if (id.includes('/node_modules/react/') || id.includes('/node_modules/react-dom/')) return 'vendor-framework';
            if (id.includes('/node_modules/gsap/') || id.includes('/node_modules/lenis/')) return 'vendor-motion';
            if (id.includes('/node_modules/lucide-react/')) return 'vendor-icons';
            if (id.includes('/node_modules/@supabase/supabase-js/')) return 'vendor-supabase';
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
