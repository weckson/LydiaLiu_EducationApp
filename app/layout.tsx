import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { MobileNav } from "@/components/MobileNav";
import { AppBoot } from "@/components/AppBoot";
// 字体自托管（npm 包打进构建产物）：
// 不再用 next/font/google —— 它在构建时联网拉字体，且 Next 14.2 解析不了
// Google Fonts 新返回的无扩展名 URL，会直接让 build 失败。
// 自托管后构建不依赖网络，安卓 App 离线也能显示字体。
import "@fontsource-variable/inter";
import "@fontsource-variable/playfair-display";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lydia's Study · 刘丽航专属留学顾问",
  description: "澳洲留学 / 移民顾问专属知识库与 AI 问答系统",
  applicationName: "Lydia's Study",
  appleWebApp: { capable: true, title: "Lydia's Study", statusBarStyle: "default" },
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/icon-192.png",
  },
};

// 手机端：铺满屏幕（含刘海/手势条区域）+ 状态栏取品牌色
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#FDF8F5",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen font-sans">
        <AppBoot />
        <header
          className="sticky top-0 z-20 backdrop-blur-xl bg-white/60 border-b border-brand-100/60"
          style={{ paddingTop: "env(safe-area-inset-top)" }}
        >
          <div className="max-w-5xl mx-auto px-4 md:px-6 py-3 md:py-4 flex items-center justify-between">
            <Link href="/" className="flex items-center gap-2.5 md:gap-3 group">
              <div className="w-9 h-9 md:w-10 md:h-10 rounded-full bg-gradient-rose-button flex items-center justify-center shadow-soft text-white text-lg font-serif">
                L
              </div>
              <div className="flex flex-col leading-tight">
                <span className="font-serif text-base md:text-lg text-ink-900 tracking-wide">
                  Lydia&apos;s Study
                </span>
                <span className="hidden sm:block text-[11px] text-ink-500 tracking-wider uppercase">
                  Australia Immigration Atelier
                </span>
              </div>
            </Link>

            {/* 桌面端导航 */}
            <nav className="hidden md:flex items-center gap-1 text-sm">
              <NavLink href="/knowledge">知识库</NavLink>
              <NavLink href="/career-match">职业</NavLink>
              <NavLink href="/assess">评估</NavLink>
              <NavLink href="/checklist">清单</NavLink>
              <NavLink href="/engine">引擎</NavLink>
              <NavLink href="/todo">待办</NavLink>
              <NavLink href="/fun">小工具</NavLink>
              <NavLink href="/settings">设置</NavLink>
              <NavLink href="/chat" highlight>
                AI 问答
              </NavLink>
            </nav>

            {/* 手机端右上角：快速新建知识 */}
            <Link
              href="/knowledge/new"
              className="md:hidden w-9 h-9 rounded-full bg-brand-50 border border-brand-200 text-brand-600 flex items-center justify-center text-xl active:scale-90 transition"
              aria-label="新增知识"
            >
              +
            </Link>
          </div>
        </header>

        <main className="max-w-5xl mx-auto px-4 md:px-6 py-6 md:py-10 pb-28 md:pb-10 animate-fade-in">
          {children}
        </main>

        <footer className="hidden md:block max-w-5xl mx-auto px-6 py-10 text-center">
          <div className="inline-flex items-center gap-3 text-xs text-ink-400 tracking-wider">
            <span className="h-px w-8 bg-gold-300/60"></span>
            <span>Lydia&apos;s Private Knowledge Atelier</span>
            <span className="h-px w-8 bg-gold-300/60"></span>
          </div>
        </footer>

        <MobileNav />
      </body>
    </html>
  );
}

function NavLink({
  href,
  children,
  highlight,
}: {
  href: string;
  children: React.ReactNode;
  highlight?: boolean;
}) {
  if (highlight) {
    return (
      <Link
        href={href}
        className="ml-2 px-4 py-2 rounded-full bg-gradient-rose-button text-white text-sm font-medium shadow-soft hover:shadow-soft-lg hover:bg-gradient-rose-button-hover transition-all duration-300 flex items-center gap-1.5"
      >
        <span className="text-[10px]">✦</span>
        {children}
      </Link>
    );
  }
  return (
    <Link
      href={href}
      className="px-4 py-2 rounded-full text-ink-600 hover:bg-brand-50 hover:text-brand-700 transition-all duration-200"
    >
      {children}
    </Link>
  );
}
