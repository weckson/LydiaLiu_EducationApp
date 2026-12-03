"use client";
// 页面加载中 / 出错 / 不存在 的统一展示

import Link from "next/link";
import { NotFoundError } from "@/lib/nav";

export function PageLoading({ text = "加载中…" }: { text?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-ink-500">
      <div className="w-8 h-8 rounded-full border-2 border-brand-200 border-t-brand-500 animate-spin" />
      <p className="mt-4 text-sm">{text}</p>
    </div>
  );
}

export function PageError({ error, backHref = "/" }: { error: Error; backHref?: string }) {
  const missing = error instanceof NotFoundError;
  return (
    <div className="text-center py-24">
      <p className="text-4xl mb-4">{missing ? "🔍" : "😢"}</p>
      <p className="text-ink-800 font-medium">{missing ? "内容不存在或已被删除" : "出错了"}</p>
      {!missing && <p className="text-sm text-ink-500 mt-2 break-all px-6">{error.message}</p>}
      <Link href={backHref} className="inline-block mt-6 text-sm text-brand-600 underline">
        返回
      </Link>
    </div>
  );
}
