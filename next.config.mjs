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
  async rewrites() {
    // LAP film maker: a plain static page (public/lap). The rider's data stays in the #hash and never reaches the server.
    return [
      { source: '/lap', destination: '/lap/index.html' },
      // Rides from the rider's own Google Timeline file, read on the phone. Never uploaded.
      { source: '/lap/google', destination: '/lap/google.html' },
      { source: '/lap/count/:step', destination: '/lap/count.html' },
    ]
  },
  async redirects() {
    return [
      { source: '/partner', destination: '/#partner', permanent: true },
      // The current Android APK. Update this one line on each Android release (not cached: permanent false).
      // APEX 2.9.0, build 13, EAS 828ebead, commit bfa60eb (22 Dec 2026).
      { source: '/android', destination: 'https://github.com/awaadnabil/apex-website/releases/download/android-2.9.0/apex-2.9.0.apk', permanent: false },
      // The address at the end of every LAP 26 film.
      { source: '/2026', destination: '/lap/google', permanent: false },
      { source: '/apex.apk', destination: '/android', permanent: false },
    ]
  },
}

export default nextConfig
