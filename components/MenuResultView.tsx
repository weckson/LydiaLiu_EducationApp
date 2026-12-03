"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import type { MenuResult, MenuTag } from "@/lib/ai/menu";

const TAG_LABEL: Record<MenuTag, string> = {
  spicy: "🌶️ 辣",
  vegetarian: "🥬 素",
  seafood: "🐟 海鲜",
  nuts: "🥜 坚果",
  pork: "🐷 猪肉",
  beef: "🐮 牛肉",
  dairy: "🥛 奶制品",
  gluten: "🌾 含麸质",
  alcohol: "🍷 含酒",
  raw: "🍣 生食",
};

export function MenuResultView({ result }: { result: MenuResult }) {
  const rec = result.recommendation;
  const [showPhrase, setShowPhrase] = useState<string | null>(null);
  const totalItems = result.sections.reduce((n, s) => n + s.items.length, 0);

  return (
    <div className="space-y-8">
      {/* 推荐 */}
      {rec.items.length > 0 && (
        <section className="rounded-3xl bg-gradient-hero p-6 shadow-soft-lg">
          <div className="text-[10px] tracking-[0.25em] uppercase text-brand-700 mb-1">
            Recommended
          </div>
          <h2 className="font-serif text-2xl text-ink-900 mb-2">推荐这样点 ✦</h2>
          {rec.summary && <p className="text-sm text-ink-600 mb-4">{rec.summary}</p>}
          <ul className="space-y-3">
            {rec.items.map((it, i) => (
              <li key={i} className="bg-white/80 rounded-2xl p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-serif text-lg text-ink-900">
                      {it.nameZh}
                      {it.qty > 1 && <span className="text-brand-600 text-base"> ×{it.qty}</span>}
                    </div>
                    <div className="text-sm text-ink-500">{it.nameEn}</div>
                  </div>
                  {it.price && <div className="text-brand-700 font-medium whitespace-nowrap">{it.price}</div>}
                </div>
                {it.reason && <p className="text-sm text-ink-600 mt-2">{it.reason}</p>}
              </li>
            ))}
          </ul>
          <div className="mt-4 flex items-center justify-between">
            <span className="text-sm text-ink-500">预计总价</span>
            <span className="font-serif text-xl text-brand-700">{rec.estimatedTotal || "—"}</span>
          </div>
          {rec.tips && (
            <p className="mt-3 text-sm text-ink-600 bg-gold-50 border border-gold-200 rounded-xl p-3">
              💡 {rec.tips}
            </p>
          )}
        </section>
      )}

      {/* 点菜英文 */}
      {result.phrases.length > 0 && (
        <section className="elegant-card p-5">
          <div className="text-[10px] tracking-[0.25em] uppercase text-gold-600 mb-1">
            Say it in English
          </div>
          <h2 className="font-serif text-xl text-ink-900 mb-1">点菜英文</h2>
          <p className="text-xs text-ink-400 mb-3">点一下放大，直接给服务员看</p>
          <ul className="space-y-2">
            {result.phrases.map((p, i) => (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => setShowPhrase(p.en)}
                  className="w-full text-left rounded-xl border border-brand-100 bg-white px-4 py-3 hover:bg-brand-50"
                >
                  <div className="text-ink-900">{p.en}</div>
                  <div className="text-xs text-ink-500 mt-0.5">{p.zh}</div>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 全部翻译 */}
      <section>
        <div className="text-[10px] tracking-[0.25em] uppercase text-gold-600 mb-1">Full Menu</div>
        <h2 className="font-serif text-2xl text-ink-900 gold-underline mb-6">
          整份菜单 <span className="text-base text-ink-400">（{totalItems} 道）</span>
        </h2>
        <div className="space-y-6">
          {result.sections.map((s, si) => (
            <div key={si} className="elegant-card p-5">
              <h3 className="font-serif text-lg text-ink-900">
                {s.nameZh || s.nameEn}
                {s.nameZh && s.nameEn && <span className="text-sm text-ink-400 ml-2">{s.nameEn}</span>}
              </h3>
              <ul className="mt-3 divide-y divide-brand-50">
                {s.items.map((it, ii) => (
                  <li key={ii} className={`py-3 ${it.conflict ? "bg-red-50 -mx-2 px-2 rounded-lg" : ""}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-ink-900 font-medium">{it.nameZh}</div>
                        <div className="text-xs text-ink-500">{it.nameEn}</div>
                      </div>
                      {it.price && <div className="text-brand-700 text-sm whitespace-nowrap">{it.price}</div>}
                    </div>
                    {it.descZh && <p className="text-sm text-ink-600 mt-1">{it.descZh}</p>}
                    {(it.tags.length > 0 || it.conflict) && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {it.conflict && (
                          <span className="inline-flex items-center text-xs px-2.5 py-1 rounded-full bg-red-100 text-red-700 border border-red-200">
                            ⚠️ {it.conflict}
                          </span>
                        )}
                        {it.tags.map((t) => (
                          <span key={t} className="tag-chip">
                            {TAG_LABEL[t] ?? t}
                          </span>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* 放大给服务员看 */}
      {showPhrase &&
        createPortal(
        <button
          type="button"
          onClick={() => setShowPhrase(null)}
          className="fixed inset-0 z-[1000] bg-white flex flex-col items-center justify-center p-8 text-center"
        >
          <div className="text-3xl leading-snug text-ink-900 font-medium">{showPhrase}</div>
          <div className="mt-10 text-sm text-ink-400">点任意处关闭</div>
        </button>,
          document.body
        )}
    </div>
  );
}
