/** @type {import('next').NextConfig} */
// 手机版：静态导出（out/），由 Capacitor 打包进 APK，不需要服务器
const nextConfig = {
  reactStrictMode: true,
  output: "export",
  images: { unoptimized: true },
  webpack: (config) => {
    // pdfjs-dist 的可选 Node 依赖，浏览器里用不到
    config.resolve.alias = { ...(config.resolve.alias || {}), canvas: false };
    config.resolve.fallback = { ...(config.resolve.fallback || {}), fs: false, path: false, crypto: false };
    return config;
  },
};

export default nextConfig;
