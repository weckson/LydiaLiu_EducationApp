import type { MetadataRoute } from "next";

// PWA manifest：手机浏览器"添加到主屏幕"时使用
// （安卓原生 App 走 Capacitor 外壳，见 mobile/）
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Lydia's Study · 留学移民顾问",
    short_name: "Lydia's Study",
    description: "澳洲留学移民顾问专属工作台",
    start_url: "/",
    display: "standalone",
    background_color: "#FDF8F5",
    theme_color: "#FDF8F5",
    orientation: "portrait",
    lang: "zh-CN",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
