"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { prisma } from "@/lib/db";
import { notFound } from "@/lib/nav";
import { useDbQuery } from "@/lib/use-db-query";
import { PageError, PageLoading } from "@/components/PageState";
import { deleteEngineRun, rerunEngine } from "@/lib/engine-actions";
import { EngineCandidateCard } from "@/components/EngineCandidateCard";
import { getAudience } from "@/lib/engine/audiences";
import { SCENARIOS } from "@/lib/engine/title-bank";

async function loadRun(id: string) {
  const run = await prisma.engineRun.findUnique({
    where: { id },
    include: {
      candidates: { orderBy: { rank: "asc" } },
    },
  });
  if (!run) notFound();
  return run;
}

export default function EngineRunPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <EngineRunInner />
    </Suspense>
  );
}

function EngineRunInner() {
  const id = useSearchParams().get("id") ?? "";
  const { data: run, error } = useDbQuery(() => loadRun(id), [id]);
  if (error) return <PageError error={error} backHref="/engine" />;
  if (!run) return <PageLoading />;

  const deleteWithId = deleteEngineRun.bind(null, run.id);
  const rerunWithId = rerunEngine.bind(null, run.id);
  const inProgress = ["PROCESSING", "GENERATING", "SCORING"].includes(run.status);
  const audience = run.audienceKey ? getAudience(run.audienceKey) : null;
  const scenario = run.scenario ? SCENARIOS[run.scenario] : null;

  let trendSources: string[] = [];
  try {
    trendSources = JSON.parse(run.trendSources ?? "[]");
  } catch {}

  return (
    <div className="space-y-6">
      {/* 面包屑 */}
      <div className="flex items-center justify-between gap-2 text-sm text-ink-500">
        <div className="flex items-center gap-2">
          <Link href="/engine" className="hover:text-brand-600 transition">
            内容引擎
          </Link>
          <span className="text-gold-400">/</span>
          <span className="text-ink-700 truncate max-w-xs">{run.topic}</span>
        </div>
        <div className="flex items-center gap-2">
          {run.status === "DONE" && (
            <form action={rerunWithId}>
              <button
                type="submit"
                className="text-xs px-3 py-1.5 rounded-full bg-gold-50 text-gold-700 border border-gold-200 hover:bg-gold-100 transition"
              >
                🔄 同配置重跑
              </button>
            </form>
          )}
          <form action={deleteWithId}>
            <button
              type="submit"
              className="text-xs px-3 py-1 rounded-full text-brand-600 hover:bg-brand-50 transition"
            >
              删除
            </button>
          </form>
        </div>
      </div>

      {/* 头部 */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-hero p-8 shadow-soft-lg">
        <div className="absolute -top-20 -right-20 w-72 h-72 rounded-full bg-white/30 blur-3xl"></div>
        <div className="relative">
          <div className="text-[10px] tracking-[0.25em] uppercase text-brand-700 mb-2">
            Engine Run
          </div>
          <h1 className="font-serif text-2xl md:text-3xl text-ink-900 mb-3">
            {run.topic}
          </h1>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="tag-chip">{run.candidateCount} 稿批量</span>
            {audience && (
              <span className="tag-chip-gold">
                {audience.emoji} {audience.label}
              </span>
            )}
            {scenario && <span className="tag-chip">{scenario.label}</span>}
            {run.useTrends && <span className="tag-chip">🔥 实时热点</span>}
            {run.tokensUsed && (
              <span className="text-[10px] text-ink-400 self-center">
                {run.tokensUsed} tokens
              </span>
            )}
          </div>
        </div>
      </section>

      {/* 进行中状态 */}
      {inProgress && (
        <section className="elegant-card p-10 text-center space-y-4">
          <div className="w-12 h-12 border-4 border-brand-200 border-t-brand-600 rounded-full animate-spin mx-auto"></div>
          <div>
            <p className="font-serif text-xl text-ink-900">
              {run.status === "GENERATING"
                ? "🏭 批量生成中..."
                : run.status === "SCORING"
                  ? "🧑‍⚖️ 交叉评审中..."
                  : "⏳ 准备中..."}
            </p>
            <p className="text-sm text-ink-500 mt-1">
              {run.statusDetail || "排队中..."}
            </p>
          </div>
          <p className="text-xs text-ink-400">
            页面自动刷新 · 全程约 1.5-3 分钟 · 可以先去做别的
          </p>
        </section>
      )}

      {/* 失败状态 */}
      {run.status === "FAILED" && (
        <section className="elegant-card p-8 text-center space-y-4 border-brand-200">
          <div className="text-4xl text-brand-500">⚠️</div>
          <h2 className="font-serif text-2xl text-ink-900">运行失败</h2>
          <p className="text-sm text-ink-600">{run.errorMessage || "未知错误"}</p>
          <div className="text-xs text-ink-500">
            常见原因：DEEPSEEK_API_KEY 未配置（会自动回退 OpenAI）、OPENAI_API_KEY 失效、网络问题
          </div>
          <form action={rerunWithId} className="inline-block">
            <button type="submit" className="btn-primary">
              🔄 重试
            </button>
          </form>
        </section>
      )}

      {/* 结果列表 */}
      {run.candidates.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[10px] tracking-[0.25em] uppercase text-gold-600 mb-1">
                Ranked Candidates
              </div>
              <h2 className="font-serif text-2xl text-ink-900">
                候选稿排名（{run.candidates.length}）
              </h2>
              <p className="text-xs text-ink-500 mt-1">
                6 维度加权（裁判 + 规则质检融合）· 👑 本批最佳 · ✨ 冠军精修版 · Top 3 附配图方案
              </p>
            </div>
          </div>

          <div className="space-y-4">
            {run.candidates.map((c) => (
              <EngineCandidateCard
                key={c.id}
                c={{
                  id: c.id,
                  personaKey: c.personaKey,
                  angle: c.angle,
                  model: c.model,
                  title: c.title,
                  titleVariants: safeArr(c.titleVariants),
                  content: c.content,
                  hashtags: safeArr(c.hashtags),
                  totalScore: c.totalScore,
                  breakdown: safeObj(c.scoreBreakdown),
                  verdict: c.judgeVerdict,
                  notes: safeArr(c.judgeNotes),
                  rank: c.rank,
                  imageBrief: safeObj(c.imageBrief),
                  lintScore: c.lintScore,
                  lintIssues: safeArr(c.lintIssues),
                  isRefined: c.isRefined,
                }}
              />
            ))}
          </div>
        </section>
      )}

      {/* 热点来源 */}
      {trendSources.length > 0 && (
        <section className="elegant-card p-5 bg-cream-50/40">
          <div className="text-[10px] tracking-[0.25em] uppercase text-gold-600 mb-2">
            Trend Sources
          </div>
          <div className="text-xs text-ink-500 mb-2">本批引用的实时信息来源</div>
          <ul className="space-y-1">
            {trendSources.slice(0, 8).map((url, i) => (
              <li key={i} className="text-xs truncate">
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-brand-600 hover:underline"
                >
                  {url}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function safeArr(s: string | null): string[] {
  if (!s) return [];
  try {
    const p = JSON.parse(s);
    return Array.isArray(p) ? p.map(String) : [];
  } catch {
    return [];
  }
}

function safeObj<T>(s: string | null): T | null {
  if (!s) return null;
  try {
    return JSON.parse(s) as T;
  } catch {
    return null;
  }
}
