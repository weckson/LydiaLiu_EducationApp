"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { prisma } from "@/lib/db";
import { updateEntry } from "@/lib/actions";
import { detailHref, notFound } from "@/lib/nav";
import { useDbQuery } from "@/lib/use-db-query";
import { PageError, PageLoading } from "@/components/PageState";
import { EntryForm } from "@/components/EntryForm";

async function loadEntry(id: string) {
  const entry = await prisma.knowledgeEntry.findUnique({
    where: { id },
    include: { tags: true },
  });
  if (!entry) notFound();
  return entry;
}

export default function EditEntryPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <EditEntry />
    </Suspense>
  );
}

function EditEntry() {
  const id = useSearchParams().get("id") ?? "";
  // 编辑中不随数据库变化刷新，避免表单被重置
  const { data: entry, error } = useDbQuery(() => loadEntry(id), [id], { live: false });
  if (error) return <PageError error={error} backHref="/knowledge" />;
  if (!entry) return <PageLoading />;

  const action = updateEntry.bind(null, entry.id);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 text-sm text-ink-500">
        <Link href="/knowledge" className="hover:text-brand-600 transition">
          知识书房
        </Link>
        <span className="text-gold-400">/</span>
        <Link
          href={detailHref("knowledge", entry.id)}
          className="hover:text-brand-600 transition truncate max-w-xs"
        >
          {entry.title}
        </Link>
        <span className="text-gold-400">/</span>
        <span className="text-ink-700">编辑</span>
      </div>

      <div>
        <div className="text-[10px] tracking-[0.25em] uppercase text-gold-600 mb-1">
          Edit Entry
        </div>
        <h1 className="font-serif text-3xl text-ink-900 gold-underline">
          编辑知识条目
        </h1>
      </div>

      <EntryForm action={action} entry={entry} submitLabel="保存修改" />
    </div>
  );
}
