"use client";

import Link from "next/link";
import { prisma } from "@/lib/db";
import { createEngineRun } from "@/lib/engine-actions";
import { EngineRunForm } from "@/components/EngineRunForm";
import { detailHref } from "@/lib/nav";
import { useDbQuery } from "@/lib/use-db-query";
import { PageError, PageLoading } from "@/components/PageState";

async function loadEngine() {
  const [runs, trendCount] = await Promise.all([
    prisma.engineRun.findMany({
      orderBy: { createdAt: "desc" },
      take: 15,
      include: { _count: { select: { candidates: true } } },
    }),
    prisma.trendTopic.count({ where: { expiresAt: { gt: new Date() } } }),
  ]);
  return { runs, trendCount };
}

export default function EnginePage() {
  const { data, error } = useDbQuery(loadEngine);
  if (error) return <PageError error={error} />;
  if (!data) return <PageLoading />;
  const { runs, trendCount } = data;

  return (
    <div className="space-y-8">
      <div>
        <div className="text-[10px] tracking-[0.25em] uppercase text-gold-600 mb-1">
          Content Engine
        </div>
        <h1 className="font-serif text-3xl text-ink-900 gold-underline">
          小红书内容引擎
        </h1>
        <p className="mt-3 text-sm text-ink-500 max-w-2xl">
          工业化流水线：实时热点 → 人设×角度矩阵批量生成（DeepSeek）→ 6 维度交叉评审排名（GPT 裁判）→ Top 3 配图方案。
          一次出 6-12 稿，挑最好的发。
        </p>
        {trendCount > 0 && (
          <div className="mt-2 inline-flex items-center gap-1.5 text-xs bg-gold-50 text-gold-700 px-3 py-1 rounded-full border border-gold-200">
            🔥 热点池：{trendCount} 条有效热点（72h 内抓取）
          </div>
        )}
      </div>

      <EngineRunForm action={createEngineRun} />

      {/* 历史运行 */}
      <div>
        <div className="text-[10px] tracking-[0.25em] uppercase text-gold-600 mb-1">
          Run History
        </div>
        <h2 className="font-serif text-xl text-ink-900 mb-4">历史批次</h2>

        {runs.length === 0 ? (
          <div className="elegant-card p-10 text-center">
            <div className="text-4xl text-gold-400 mb-2">🏭</div>
            <p className="text-ink-500 text-sm">还没有运行过，启动第一批吧</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {runs.map((r) => {
              const statusMeta =
                r.status === "DONE"
                  ? { label: "已完成", color: "bg-green-50 text-green-700 border-green-200" }
                  : r.status === "FAILED"
                    ? { label: "失败", color: "bg-brand-50 text-brand-700 border-brand-200" }
                    : { label: r.statusDetail || "进行中", color: "bg-gold-50 text-gold-700 border-gold-200" };
              return (
                <li key={r.id}>
                  <Link
                    href={detailHref("engine", r.id)}
                    className="elegant-card elegant-card-hover block p-4 group"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <h3 className="font-serif text-base text-ink-900 group-hover:text-brand-700 transition truncate">
                          {r.topic}
                        </h3>
                        <div className="mt-1 flex items-center gap-2 text-xs text-ink-500">
                          <span>{r.candidateCount} 稿</span>
                          {r._count.candidates > 0 && (
                            <>
                              <span className="text-ink-300">·</span>
                              <span>已出 {r._count.candidates} 稿</span>
                            </>
                          )}
                          {r.useTrends && (
                            <>
                              <span className="text-ink-300">·</span>
                              <span>🔥 带热点</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 flex-shrink-0">
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full border ${statusMeta.color}`}
                        >
                          {statusMeta.label}
                        </span>
                        <time className="text-xs text-ink-400">
                          {new Date(r.createdAt).toLocaleString("zh-CN", {
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </time>
                      </div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
