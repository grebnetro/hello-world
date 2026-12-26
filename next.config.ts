import type { NextConfig } from 'next';

// Static export: no server, no API routes, data stays in the browser.
const nextConfig: NextConfig = { output: 'export' };

export default nextConfig;
