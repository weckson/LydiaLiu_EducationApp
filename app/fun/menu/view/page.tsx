"use client";

import Link from "next/link";
import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { prisma } from "@/lib/db";
import { notFound } from "@/lib/nav";
import { useDbQuery } from "@/lib/use-db-query";
import { PageError, PageLoading } from "@/components/PageState";
import { MenuResultView } from "@/components/MenuResultView";
import type { MenuResult } from "@/lib/ai/menu";

async function loadScan(id: string) {
  const scan = await prisma.menuScan.findUnique({ where: { id } });
  if (!scan) notFound();
  return scan;
}

export default function MenuViewPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <MenuViewInner />
    </Suspense>
  );
}

function MenuViewInner() {
  const router = useRouter();
  const id = useSearchParams().get("id") ?? "";
  const { data: scan, error } = useDbQuery(() => loadScan(id), [id]);
  if (error) return <PageError error={error} backHref="/fun/menu" />;
  if (!scan) return <PageLoading />;

  let result: MenuResult | null = null;
  try {
    result = JSON.parse(scan.result);
  } catch {}

  async function remove() {
    if (!confirm("删除这条菜单记录？")) return;
    await prisma.menuScan.delete({ where: { id } });
    router.push("/fun/menu");
  }

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-2 text-sm text-ink-500">
        <Link href="/fun/menu" className="hover:text-brand-600 transition">
          菜单翻译
        </Link>
        <span className="text-gold-400">/</span>
        <span className="text-ink-700 truncate">{scan.title}</span>
      </div>

      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[10px] tracking-[0.25em] uppercase text-gold-600 mb-1">
            {result?.cuisine || "Menu"}
          </div>
          <h1 className="font-serif text-3xl text-ink-900 gold-underline">{scan.title}</h1>
        </div>
        <button type="button" onClick={remove} className="btn-ghost text-sm border border-brand-100 flex-shrink-0">
          删除
        </button>
      </div>

      {result ? <MenuResultView result={result} /> : <p className="text-ink-500">这条记录的内容损坏了。</p>}

      <Link href="/fun/menu" className="btn-secondary w-full">
        ✦ 再翻译一份菜单
      </Link>
    </div>
  );
}
