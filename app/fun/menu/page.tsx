"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { prisma } from "@/lib/db";
import { useDbQuery } from "@/lib/use-db-query";
import { hasOpenAIKey } from "@/lib/settings";
import {
  analyzeMenu,
  DEFAULT_PREFS,
  imageFileToDataUrl,
  loadPrefs,
  savePrefs,
  type MenuPrefs,
} from "@/lib/ai/menu";

const MAX_IMAGES = 4;

const SPICE_OPTIONS: { value: MenuPrefs["spice"]; label: string }[] = [
  { value: "none", label: "不吃辣" },
  { value: "mild", label: "微辣" },
  { value: "medium", label: "中辣" },
  { value: "hot", label: "很能吃辣" },
];

async function loadHistory() {
  return prisma.menuScan.findMany({
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, thumbnail: true, createdAt: true, imageCount: true },
    take: 50,
  });
}

export default function MenuPage() {
  const router = useRouter();
  const [images, setImages] = useState<string[]>([]);
  const [menuText, setMenuText] = useState("");
  const [showText, setShowText] = useState(false);
  const [prefs, setPrefs] = useState<MenuPrefs>(DEFAULT_PREFS);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [hasKey, setHasKey] = useState(true);
  const cameraRef = useRef<HTMLInputElement>(null);
  const albumRef = useRef<HTMLInputElement>(null);
  const { data: history } = useDbQuery(loadHistory);

  useEffect(() => {
    setPrefs(loadPrefs());
    setHasKey(hasOpenAIKey());
  }, []);

  function updatePrefs(p: Partial<MenuPrefs>) {
    setPrefs((old) => {
      const next = { ...old, ...p };
      savePrefs(next);
      return next;
    });
  }

  async function addFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setErr(null);
    const room = MAX_IMAGES - images.length;
    if (room <= 0) {
      setErr(`最多 ${MAX_IMAGES} 张，先删掉一张再加`);
      return;
    }
    try {
      const picked = Array.from(files).slice(0, room);
      const urls = await Promise.all(picked.map((f) => imageFileToDataUrl(f)));
      setImages((old) => [...old, ...urls]);
      if (files.length > room) setErr(`最多 ${MAX_IMAGES} 张，多出来的没有加进来`);
    } catch (e: any) {
      setErr(e?.message || "图片处理失败");
    }
  }

  async function makeThumb(dataUrl: string): Promise<string> {
    const blob = await (await fetch(dataUrl)).blob();
    return imageFileToDataUrl(new File([blob], "t.jpg", { type: "image/jpeg" }), 240, 0.7);
  }

  async function run() {
    setErr(null);
    setBusy(true);
    try {
      const result = await analyzeMenu(images, showText ? menuText : "", prefs);
      const title =
        result.restaurant || (result.cuisine ? `${result.cuisine}菜单` : "菜单");
      const scan = await prisma.menuScan.create({
        data: {
          title,
          imageCount: images.length,
          prefs: JSON.stringify(prefs),
          result: JSON.stringify(result),
          thumbnail: images[0] ? await makeThumb(images[0]) : null,
        },
      });
      router.push(`/fun/menu/view?id=${encodeURIComponent(scan.id)}`);
    } catch (e: any) {
      setErr(e?.message || "出错了，请重试");
      setBusy(false);
    }
  }

  const canRun = !busy && (images.length > 0 || (showText && menuText.trim().length > 0));

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-2 text-sm text-ink-500">
        <Link href="/fun" className="hover:text-brand-600 transition">
          小工具
        </Link>
        <span className="text-gold-400">/</span>
        <span className="text-ink-700">菜单翻译</span>
      </div>

      <div>
        <div className="text-[10px] tracking-[0.25em] uppercase text-gold-600 mb-1">Menu Helper</div>
        <h1 className="font-serif text-3xl md:text-4xl text-ink-900 gold-underline">菜单翻译 · 帮我点菜</h1>
        <p className="mt-3 text-sm text-ink-500">
          拍下菜单，AI 帮你翻译整份菜单、按口味推荐一套点法，再给几句点菜英文。
        </p>
      </div>

      {!hasKey && (
        <Link
          href="/settings"
          className="block rounded-2xl border border-gold-300 bg-gold-50 p-4 text-sm text-ink-700"
        >
          🔑 这个功能要用 OpenAI 密钥 —— 点这里去「设置」填写
        </Link>
      )}

      {/* ① 菜单照片 */}
      <section className="elegant-card p-5 space-y-4">
        <h2 className="font-serif text-xl text-ink-900">① 拍菜单</h2>
        <div className="grid grid-cols-2 gap-3">
          <button type="button" className="btn-primary" onClick={() => cameraRef.current?.click()} disabled={busy}>
            📷 拍照
          </button>
          <button type="button" className="btn-secondary" onClick={() => albumRef.current?.click()} disabled={busy}>
            🖼️ 从相册选
          </button>
        </div>
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <input
          ref={albumRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        {images.length > 0 && (
          <div className="grid grid-cols-4 gap-2">
            {images.map((src, i) => (
              <div key={i} className="relative aspect-[3/4] rounded-xl overflow-hidden border border-brand-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={`菜单 ${i + 1}`} className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => setImages((old) => old.filter((_, j) => j !== i))}
                  className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/60 text-white text-xs"
                  aria-label="删除这张"
                  disabled={busy}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
        <p className="text-xs text-ink-400">
          长菜单可以分几张拍，最多 {MAX_IMAGES} 张。拍正、拍清楚效果最好。
        </p>
        <button type="button" className="text-sm text-brand-600" onClick={() => setShowText((v) => !v)}>
          {showText ? "▲ 收起文字输入" : "▼ 没法拍照？粘贴菜单文字"}
        </button>
        {showText && (
          <textarea
            className="input-elegant min-h-[140px]"
            placeholder="把菜单文字粘贴到这里（比如网上菜单复制下来的）"
            value={menuText}
            onChange={(e) => setMenuText(e.target.value)}
            disabled={busy}
          />
        )}
      </section>

      {/* ② 偏好 */}
      <section className="elegant-card p-5 space-y-4">
        <h2 className="font-serif text-xl text-ink-900">② 你的口味</h2>
        <p className="text-xs text-ink-400 -mt-2">会自动记住，下次不用再填</p>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-sm text-ink-600">几个人吃</span>
            <div className="mt-1 flex items-center gap-2">
              <button
                type="button"
                className="btn-ghost border border-brand-100 !px-3"
                onClick={() => updatePrefs({ people: Math.max(1, prefs.people - 1) })}
              >
                −
              </button>
              <span className="font-serif text-xl w-8 text-center">{prefs.people}</span>
              <button
                type="button"
                className="btn-ghost border border-brand-100 !px-3"
                onClick={() => updatePrefs({ people: Math.min(20, prefs.people + 1) })}
              >
                ＋
              </button>
            </div>
          </label>
          <label className="block">
            <span className="text-sm text-ink-600">每人预算（澳元）</span>
            <input
              className="input-elegant mt-1"
              inputMode="numeric"
              placeholder="不限"
              value={prefs.budget}
              onChange={(e) => updatePrefs({ budget: e.target.value.replace(/[^\d]/g, "") })}
            />
          </label>
        </div>

        <div>
          <span className="text-sm text-ink-600">辣度</span>
          <div className="mt-1 flex flex-wrap gap-2">
            {SPICE_OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                onClick={() => updatePrefs({ spice: o.value })}
                className={`px-4 py-1.5 rounded-full text-sm border transition ${
                  prefs.spice === o.value
                    ? "bg-brand-500 text-white border-brand-500"
                    : "bg-white text-ink-700 border-brand-100"
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>

        <label className="block">
          <span className="text-sm text-ink-600">忌口 / 过敏</span>
          <input
            className="input-elegant mt-1"
            placeholder="比如：不吃牛肉，海鲜过敏"
            value={prefs.avoid}
            onChange={(e) => updatePrefs({ avoid: e.target.value })}
          />
        </label>

        <label className="block">
          <span className="text-sm text-ink-600">今天想吃点什么（可不填）</span>
          <input
            className="input-elegant mt-1"
            placeholder="比如：清淡一点、想吃肉、有汤"
            value={prefs.craving}
            onChange={(e) => updatePrefs({ craving: e.target.value })}
          />
        </label>
      </section>

      {err && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{err}</div>
      )}

      <button type="button" className="btn-primary w-full !py-4 text-lg" onClick={run} disabled={!canRun}>
        {busy ? "AI 正在看菜单…（约 20-60 秒）" : "✦ 翻译并推荐"}
      </button>

      {/* 历史 */}
      {history && history.length > 0 && (
        <section>
          <div className="text-[10px] tracking-[0.25em] uppercase text-gold-600 mb-1">History</div>
          <h2 className="font-serif text-2xl text-ink-900 gold-underline mb-5">菜单记录</h2>
          <ul className="space-y-3">
            {history.map((h: any) => (
              <li key={h.id}>
                <Link
                  href={`/fun/menu/view?id=${encodeURIComponent(h.id)}`}
                  className="elegant-card elegant-card-hover p-3 flex items-center gap-3"
                >
                  {h.thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={h.thumbnail} alt="" className="w-14 h-14 rounded-xl object-cover flex-shrink-0" />
                  ) : (
                    <div className="w-14 h-14 rounded-xl bg-brand-50 flex items-center justify-center text-2xl flex-shrink-0">
                      🍽️
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-serif text-lg text-ink-900 truncate">{h.title}</div>
                    <div className="text-xs text-ink-400">
                      {new Date(h.createdAt).toLocaleString("zh-CN", {
                        month: "numeric",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </div>
                  </div>
                  <span className="text-brand-600">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
