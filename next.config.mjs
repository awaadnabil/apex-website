/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  experimental: {
    // Three root layouts ((legacy), (site), (ar)) need one 404 for unmatched URLs.
    globalNotFound: true,
  },
  async redirects() {
    return [
      { source: '/partner', destination: '/#partner', permanent: true },
      // The current Android APK. Update this one line on each Android release (not cached: permanent false).
      // APEX 2.9.0, build 13, EAS 828ebead, commit bfa60eb (22 Dec 2026).
      { source: '/android', destination: 'https://expo.dev/artifacts/eas/W0nowq8wk-uDU31Q0gD4zk37KdNIWLch75OirOPp27E.apk', permanent: false },
      { source: '/apex.apk', destination: '/android', permanent: false },
    ]
  },
}

export default nextConfig
