"use client";

// 手机端底部 Tab 栏（md 以下显示）
// 5 个主入口 + "更多"抽屉，像原生 App 一样用拇指操作

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "首页", icon: "🏠", match: (p: string) => p === "/" },
  { href: "/knowledge", label: "知识库", icon: "📚", match: (p: string) => p.startsWith("/knowledge") },
  { href: "/engine", label: "引擎", icon: "🏭", match: (p: string) => p.startsWith("/engine") || p.startsWith("/content") },
  { href: "/chat", label: "问答", icon: "✦", match: (p: string) => p.startsWith("/chat") },
];

const MORE = [
  { href: "/career-match", label: "职业匹配", icon: "🧭" },
  { href: "/assess", label: "移民评估", icon: "📊" },
  { href: "/checklist", label: "材料清单", icon: "✅" },
  { href: "/todo", label: "待办", icon: "📝" },
  { href: "/fun/menu", label: "菜单翻译", icon: "📸" },
  { href: "/fun", label: "小工具", icon: "🎮" },
  { href: "/knowledge/upload", label: "文件导入", icon: "📄" },
  { href: "/settings", label: "设置", icon: "⚙️" },
];

export function MobileNav() {
  const pathname = usePathname() ?? "/";
  const [open, setOpen] = useState(false);

  // 路由变化时收起抽屉
  useEffect(() => setOpen(false), [pathname]);

  // 聊天详情页有自己的底部输入框，隐藏 Tab 栏避免遮挡
  if (/^\/chat\/[^/]+/.test(pathname)) return null;

  const moreActive = MORE.some((m) => pathname.startsWith(m.href));

  return (
    <>
      {/* 抽屉遮罩 */}
      {open && (
        <div
          className="md:hidden fixed inset-0 z-30 bg-ink-900/30 backdrop-blur-sm"
          onClick={() => setOpen(false)}
        />
      )}

      {/* 更多抽屉 */}
      <div
        className={`md:hidden fixed left-0 right-0 z-40 bg-white rounded-t-3xl shadow-soft-xl transition-transform duration-300 ease-out ${
          open ? "translate-y-0" : "translate-y-full"
        }`}
        style={{ bottom: 0, paddingBottom: "calc(4.5rem + env(safe-area-inset-bottom))" }}
      >
        <div className="w-10 h-1 bg-cream-300 rounded-full mx-auto mt-3 mb-4" />
        <div className="grid grid-cols-3 gap-3 px-5 pb-2">
          {MORE.map((m) => (
            <Link
              key={m.href}
              href={m.href}
              className={`flex flex-col items-center gap-1 py-3 rounded-2xl border transition active:scale-95 ${
                pathname.startsWith(m.href)
                  ? "bg-brand-50 border-brand-200 text-brand-700"
                  : "bg-cream-50/60 border-cream-200 text-ink-700"
              }`}
            >
              <span className="text-2xl">{m.icon}</span>
              <span className="text-xs">{m.label}</span>
            </Link>
          ))}
        </div>
      </div>

      {/* 底部 Tab 栏 */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white/90 backdrop-blur-xl border-t border-brand-100/60"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="grid grid-cols-5 h-16">
          {TABS.map((t) => {
            const active = t.match(pathname);
            return (
              <Link
                key={t.href}
                href={t.href}
                className={`flex flex-col items-center justify-center gap-0.5 transition active:scale-90 ${
                  active ? "text-brand-600" : "text-ink-500"
                }`}
              >
                <span className={`text-xl leading-none ${active ? "" : "grayscale opacity-70"}`}>
                  {t.icon}
                </span>
                <span className={`text-[11px] ${active ? "font-semibold" : ""}`}>{t.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className={`flex flex-col items-center justify-center gap-0.5 transition active:scale-90 ${
              open || moreActive ? "text-brand-600" : "text-ink-500"
            }`}
          >
            <span className="text-xl leading-none">{open ? "✕" : "☰"}</span>
            <span className={`text-[11px] ${open || moreActive ? "font-semibold" : ""}`}>更多</span>
          </button>
        </div>
      </nav>
    </>
  );
}
