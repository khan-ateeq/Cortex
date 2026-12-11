import type { NextConfig } from 'next';

const config: NextConfig = {
  // migrations are read at runtime by the Postgres store
  outputFileTracingIncludes: { '/api/**/*': ['./drizzle/**/*'], '/': ['./drizzle/**/*'] },
  output: process.env.DOCKER_BUILD ? 'standalone' : undefined,
  poweredByHeader: false,
  async headers() {
    return [{ source: '/(.*)', headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' }, { key: 'X-Frame-Options', value: 'DENY' }] }];
  },
};
export default config;
