import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'
import { loadEnvConfig } from '@next/env'
import { APP_VERSION } from './lib/version'

const projectDir = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(projectDir, '../..')

// Ensure environment variables from both package and monorepo root are loaded
loadEnvConfig(rootDir)
loadEnvConfig(projectDir)

const nextConfig: NextConfig = {
  reactStrictMode: true,
  devIndicators: false,

  turbopack: {
    root: rootDir,
  },

  transpilePackages: ['@klyro/core'],
  eslint: {
    ignoreDuringBuilds: true,
  },
  env: {
    NEXT_PUBLIC_APP_VERSION: APP_VERSION,
    NEXT_PUBLIC_VERSION: APP_VERSION,
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'avatars.githubusercontent.com',
      },
      {
        protocol: 'https',
        hostname: '*.supabase.co',
      },
      {
        protocol: 'https',
        hostname: '**',
      },
      {
        protocol: 'http',
        hostname: 'localhost',
      },
    ],
  },
}

export default nextConfig
