import path from 'node:path';
import type { NextConfig } from 'next';

const monorepoRoot = path.join(process.cwd(), '..', '..');

const config: NextConfig = {
  typescript: { tsconfigPath: 'tsconfig.build.json' },
  transpilePackages: ['@reminder/shared'],
  // Native modules used by the wallpaper renderer.
  serverExternalPackages: ['@resvg/resvg-js', 'sharp'],
  outputFileTracingRoot: monorepoRoot,
  // Fonts and the paper texture are read from disk at runtime.
  outputFileTracingIncludes: { '/api/wallpaper': ['./assets/**/*'] },
  turbopack: { root: monorepoRoot },
};

export default config;
