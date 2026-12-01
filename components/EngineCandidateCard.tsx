"use client";

import { useState } from "react";
import { PERSONAS } from "@/lib/engine/personas";
import { copyText } from "@/lib/clipboard";
import type { ScoreBreakdown } from "@/lib/engine/scoring";
import type { ImageBrief } from "@/lib/engine/image-director";

type CandidateData = {
  id: string;
  personaKey: string;
  angle: string;
  model: string;
  title: string;
  titleVariants: string[];
  content: string;
  hashtags: string[];
  totalScore: number | null;
  breakdown: ScoreBreakdown | null;
  verdict: string | null;
  notes: string[];
  rank: number | null;
  imageBrief: ImageBrief | null;
  lintScore?: number | null;
  lintIssues?: string[];
  isRefined?: boolean;
};

const DIMENSION_LABELS: Record<keyof ScoreBreakdown, string> = {
  hook: "钩子力",
  authenticity: "真人感",
  topicality: "时效性",
  value: "信息价值",
  engagement: "互动潜力",
  accuracy: "合规准确",
};

export function EngineCandidateCard({ c }: { c: CandidateData }) {
  const [expanded, setExpanded] = useState(c.rank === 1);
  const [copied, setCopied] = useState(false);

  const persona = PERSONAS.find((p) => p.key === c.personaKey);
  const isTop3 = (c.rank ?? 99) <= 3;

  const fullText = `${c.title}\n\n${c.content}\n\n${c.hashtags.join(" ")}`;

  const copy = async (text: string) => {
    if (await copyText(text)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const rankBadge =
    c.rank === 1
      ? "bg-gradient-to-br from-gold-400 to-gold-600 text-white"
      : c.rank === 2
        ? "bg-gradient-to-br from-ink-300 to-ink-500 text-white"
        : c.rank === 3
          ? "bg-gradient-rose-button text-white"
          : "bg-cream-100 text-ink-500 border border-cream-300";

  return (
    <article
      className={`elegant-card overflow-hidden ${
        c.rank === 1 ? "ring-2 ring-gold-400 shadow-soft-lg" : ""
      }`}
    >
      {/* 头部：排名 + 人设 + 分数 */}
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="w-full text-left p-5 hover:bg-cream-50/40 transition"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 flex-1 min-w-0">
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center font-serif text-lg flex-shrink-0 shadow-soft ${rankBadge}`}
            >
              {c.rank === 1 ? "👑" : `#${c.rank}`}
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="font-serif text-lg text-ink-900 leading-snug">
                {c.title}
              </h3>
              <div className="mt-1.5 flex items-center gap-2 flex-wrap text-xs">
                {persona && (
                  <span className="tag-chip-gold">
                    {persona.emoji} {persona.name}
                  </span>
                )}
                <span className="tag-chip">{c.angle}</span>
                {c.isRefined && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-gradient-to-r from-gold-300 to-gold-500 text-white">
                    ✨ 精修版
                  </span>
                )}
                {c.lintScore != null && (
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full border ${
                      c.lintScore >= 75
                        ? "bg-green-50 text-green-700 border-green-200"
                        : c.lintScore >= 55
                          ? "bg-gold-50 text-gold-700 border-gold-200"
                          : "bg-brand-50 text-brand-700 border-brand-200"
                    }`}
                  >
                    质检 {c.lintScore}
                  </span>
                )}
                <span className="text-[10px] text-ink-400">{c.model}</span>
              </div>
            </div>
          </div>
          <div className="text-right flex-shrink-0">
            <div className="font-serif text-3xl text-brand-600">
              {c.totalScore?.toFixed(1) ?? "—"}
            </div>
            <div className="text-[10px] text-ink-400">综合分</div>
          </div>
        </div>

        {c.verdict && (
          <div className="mt-3 text-xs text-ink-600 italic bg-cream-50/60 rounded-lg px-3 py-2">
            🧑‍⚖️ {c.verdict}
          </div>
        )}
      </button>

      {/* 展开区 */}
      {expanded && (
        <div className="border-t border-cream-200 p-5 space-y-5">
          {/* 分数条 */}
          {c.breakdown && (
            <div>
              <SectionLabel>评分明细</SectionLabel>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-2 mt-2">
                {(Object.keys(DIMENSION_LABELS) as (keyof ScoreBreakdown)[]).map(
                  (k) => (
                    <ScoreBar
                      key={k}
                      label={DIMENSION_LABELS[k]}
                      value={c.breakdown![k]}
                    />
                  )
                )}
              </div>
            </div>
          )}

          {/* 正文 */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <SectionLabel>正文</SectionLabel>
              <button
                onClick={() => copy(fullText)}
                className="btn-secondary text-xs"
              >
                {copied ? "✓ 已复制" : "📋 复制全文"}
              </button>
            </div>
            <div className="bg-cream-50/40 border border-cream-200 rounded-xl p-4 text-sm text-ink-800 whitespace-pre-wrap leading-relaxed max-h-96 overflow-y-auto">
              {c.content}
            </div>
          </div>

          {/* 备选标题 */}
          {c.titleVariants.length > 0 && (
            <div>
              <SectionLabel>备选标题</SectionLabel>
              <ul className="mt-2 space-y-1">
                {c.titleVariants.map((v, i) => (
                  <li
                    key={i}
                    className="text-xs text-ink-700 bg-white border border-cream-200 rounded-lg px-3 py-1.5 flex items-center justify-between gap-2"
                  >
                    <span className="flex-1">{v}</span>
                    <button
                      onClick={() => copy(v)}
                      className="text-brand-600 hover:text-brand-700 flex-shrink-0"
                    >
                      复制
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Hashtags */}
          {c.hashtags.length > 0 && (
            <div>
              <SectionLabel>Hashtags</SectionLabel>
              <div className="mt-2 flex flex-wrap gap-1">
                {c.hashtags.map((h, i) => (
                  <span
                    key={i}
                    className="text-[11px] px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-100"
                  >
                    {h}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* 规则质检问题 */}
          {c.lintIssues && c.lintIssues.length > 0 && (
            <div>
              <SectionLabel>规则质检发现</SectionLabel>
              <ul className="mt-2 space-y-1 text-xs text-ink-600">
                {c.lintIssues.map((n, i) => (
                  <li key={i} className={n.startsWith("违规") ? "text-brand-700 font-medium" : ""}>
                    {n.startsWith("违规") ? "🚫" : "·"} {n}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* 改进建议 */}
          {c.notes.length > 0 && (
            <div>
              <SectionLabel>裁判改进建议</SectionLabel>
              <ul className="mt-2 space-y-1 text-xs text-ink-600">
                {c.notes.map((n, i) => (
                  <li key={i}>• {n}</li>
                ))}
              </ul>
            </div>
          )}

          {/* 配图方案（Top 3） */}
          {isTop3 && c.imageBrief && (
            <div className="bg-gradient-hero/40 rounded-2xl p-4 border border-gold-200">
              <SectionLabel>🎨 配图方案（可直接执行）</SectionLabel>
              <div className="mt-3 space-y-2 text-sm">
                <BriefRow label="封面类型" value={`${c.imageBrief.coverType}（${c.imageBrief.coverRatio}）`} />
                <BriefRow label="封面大字" value={c.imageBrief.overlayTitle} bold />
                {c.imageBrief.overlaySubtitle && (
                  <BriefRow label="封面小字" value={c.imageBrief.overlaySubtitle} />
                )}
                <BriefRow label="配色" value={c.imageBrief.palette} />
                <BriefRow label="字体" value={c.imageBrief.fontHint} />
                <BriefRow label="排版" value={c.imageBrief.layout} />
                {c.imageBrief.innerShots.length > 0 && (
                  <div>
                    <div className="text-xs text-ink-500 mb-1">内页图清单：</div>
                    <ul className="space-y-1 text-xs text-ink-700">
                      {c.imageBrief.innerShots.map((s, i) => (
                        <li key={i} className="flex gap-1.5">
                          <span className="text-gold-500 flex-shrink-0">→</span>
                          <span>{s}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <BriefRow label="制作工具" value={c.imageBrief.toolHint} />
                {c.imageBrief.notes && (
                  <div className="text-xs text-brand-700 bg-brand-50 rounded-lg px-3 py-2">
                    ⚠️ {c.imageBrief.notes}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-[10px] tracking-[0.2em] uppercase text-gold-600">
      {children}
    </div>
  );
}

function ScoreBar({ label, value }: { label: string; value: number }) {
  const color =
    value >= 80
      ? "bg-gradient-to-r from-green-300 to-green-500"
      : value >= 60
        ? "bg-gradient-to-r from-gold-300 to-gold-500"
        : "bg-gradient-to-r from-brand-300 to-brand-500";
  return (
    <div>
      <div className="flex items-center justify-between text-[11px] mb-0.5">
        <span className="text-ink-600">{label}</span>
        <span className="font-serif text-ink-900">{value}</span>
      </div>
      <div className="h-1.5 bg-cream-100 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full ${color}`}
          style={{ width: `${Math.min(100, value)}%` }}
        />
      </div>
    </div>
  );
}

function BriefRow({
  label,
  value,
  bold,
}: {
  label: string;
  value: string;
  bold?: boolean;
}) {
  return (
    <div className="flex gap-2 text-xs">
      <span className="text-ink-500 flex-shrink-0 min-w-[4.5rem]">{label}：</span>
      <span className={bold ? "text-ink-900 font-bold text-sm" : "text-ink-700"}>
        {value || "—"}
      </span>
    </div>
  );
}
