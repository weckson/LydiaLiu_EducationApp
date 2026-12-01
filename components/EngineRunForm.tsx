"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { PERSONAS } from "@/lib/engine/personas";
import { AUDIENCES } from "@/lib/engine/audiences";
import { SCENARIOS } from "@/lib/engine/title-bank";
import { HOT_TOPICS, CATEGORY_LABELS, type TopicCategory } from "@/lib/content-topics";

export function EngineRunForm({
  action,
}: {
  action: (formData: FormData) => void | Promise<void>;
}) {
  const [topic, setTopic] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<TopicCategory | "ALL">("ALL");

  const filteredTopics =
    selectedCategory === "ALL"
      ? HOT_TOPICS.slice(0, 20)
      : HOT_TOPICS.filter((t) => t.category === selectedCategory);

  return (
    <form action={action} className="space-y-6">
      {/* 主题 */}
      <Section title="主题" subtitle="Topic" icon="🎯">
        <div className="flex flex-wrap gap-1.5 mb-3">
          <CatChip
            label="全部"
            active={selectedCategory === "ALL"}
            onClick={() => setSelectedCategory("ALL")}
          />
          {(Object.keys(CATEGORY_LABELS) as TopicCategory[]).map((c) => (
            <CatChip
              key={c}
              label={`${CATEGORY_LABELS[c].emoji} ${CATEGORY_LABELS[c].label}`}
              active={selectedCategory === c}
              onClick={() => setSelectedCategory(c)}
            />
          ))}
        </div>
        <div className="max-h-44 overflow-y-auto border border-cream-200 rounded-xl p-2 bg-cream-50/30 mb-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-1">
            {filteredTopics.map((t, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setTopic(t.title)}
                className={`text-left text-xs px-3 py-1.5 rounded-lg border transition ${
                  topic === t.title
                    ? "bg-brand-50 border-brand-400 text-brand-800"
                    : "bg-white border-cream-200 hover:border-brand-200"
                }`}
              >
                {t.trend && <span className="mr-1">{t.trend}</span>}
                {t.title}
              </button>
            ))}
          </div>
        </div>
        <input
          name="topic"
          required
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="输入主题或从上面快选，如：485 工签新政对在读生的影响"
          className="input-elegant"
        />
      </Section>

      {/* 受众 + 场景 */}
      <Section title="受众与场景" subtitle="Audience & Scenario" icon="🧬">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="block">
            <span className="block text-sm font-medium text-ink-700 mb-1.5">
              精细受众画像（强烈建议选）
            </span>
            <select name="audienceKey" defaultValue="" className="input-elegant cursor-pointer">
              <option value="">不指定（通用）</option>
              {AUDIENCES.map((a) => (
                <option key={a.key} value={a.key}>
                  {a.emoji} {a.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="block text-sm font-medium text-ink-700 mb-1.5">
              阅读场景
            </span>
            <select name="scenario" defaultValue="" className="input-elegant cursor-pointer">
              <option value="">不指定</option>
              {Object.entries(SCENARIOS).map(([key, s]) => (
                <option key={key} value={key}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </Section>

      {/* 人设 */}
      <Section title="创作者人设" subtitle="Personas" icon="🎭">
        <div className="text-xs text-ink-500 mb-3">
          不选 = 系统根据主题自动挑 3 个最合适的。选了则只用选中的人设轮换。
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
          {PERSONAS.map((p) => (
            <label key={p.key} className="cursor-pointer">
              <input
                type="checkbox"
                name="personaKeys"
                value={p.key}
                className="peer sr-only"
              />
              <div className="px-3 py-2.5 rounded-xl border border-cream-300 bg-white hover:border-brand-300 peer-checked:bg-brand-50 peer-checked:border-brand-400 peer-checked:ring-2 peer-checked:ring-brand-200 transition">
                <div className="text-sm font-medium text-ink-800">
                  {p.emoji} {p.name}
                </div>
                <div className="text-[10px] text-ink-500 mt-0.5 leading-snug">
                  {p.tagline}
                </div>
              </div>
            </label>
          ))}
        </div>
      </Section>

      {/* 批量配置 */}
      <Section title="批量与热点" subtitle="Batch Config" icon="⚙️">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="block">
            <span className="block text-sm font-medium text-ink-700 mb-1.5">
              候选稿数量
            </span>
            <select name="candidateCount" defaultValue="6" className="input-elegant cursor-pointer">
              <option value="6">6 稿（~90 秒 / ~¥0.5）</option>
              <option value="9">9 稿（~2 分钟 / ~¥0.8）</option>
              <option value="12">12 稿（~2.5 分钟 / ~¥1.0）</option>
            </select>
          </label>
          <div className="flex items-end pb-1">
            <label className="flex items-start gap-2 cursor-pointer select-none bg-gold-50/50 p-3 rounded-xl border border-gold-200 w-full">
              <input type="checkbox" name="useTrends" defaultChecked className="mt-0.5" />
              <div>
                <div className="text-sm text-ink-700 font-medium">
                  🔥 注入实时热点（推荐）
                </div>
                <div className="text-[10px] text-ink-500 mt-0.5">
                  先抓近 7 天政策动态和社媒热议，内容自带新鲜感（72h 热点池复用，多数时候免费）
                </div>
              </div>
            </label>
          </div>
        </div>
        <label className="block mt-3">
          <span className="block text-sm font-medium text-ink-700 mb-1.5">
            额外要求（可选）
          </span>
          <textarea
            name="extraInstructions"
            rows={2}
            placeholder="如：必须提到 7 月 1 日生效 / 结尾引导私信 / 别用『姐妹』这个词"
            className="input-elegant text-sm"
          />
        </label>
      </Section>

      <div className="elegant-card p-5 flex items-center justify-between flex-wrap gap-4">
        <div className="text-xs text-ink-500">
          提交后立即跳转到结果页，可看到实时进度（生成 → 评分 → 配图）
        </div>
        <SubmitButton />
      </div>
    </form>
  );
}

function Section({
  title,
  subtitle,
  icon,
  children,
}: {
  title: string;
  subtitle: string;
  icon: string;
  children: React.ReactNode;
}) {
  return (
    <section className="elegant-card p-6 space-y-4">
      <div className="flex items-center gap-3 pb-3 border-b border-dashed border-gold-300/50">
        <div className="text-2xl">{icon}</div>
        <div>
          <div className="text-[10px] tracking-[0.25em] uppercase text-gold-600">
            {subtitle}
          </div>
          <h2 className="font-serif text-xl text-ink-900">{title}</h2>
        </div>
      </div>
      {children}
    </section>
  );
}

function CatChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-xs px-3 py-1 rounded-full border transition ${
        active
          ? "bg-gradient-rose-button text-white border-transparent shadow-soft"
          : "bg-white text-ink-600 border-cream-300 hover:border-brand-300"
      }`}
    >
      {label}
    </button>
  );
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="bg-gradient-rose-button hover:bg-gradient-rose-button-hover disabled:opacity-70 disabled:cursor-wait text-white px-8 py-3 rounded-full font-medium shadow-soft hover:shadow-soft-lg transition-all duration-300 flex items-center gap-2"
    >
      {pending ? (
        <>
          <span className="inline-block w-4 h-4 border-2 border-white/50 border-t-white rounded-full animate-spin"></span>
          启动中...
        </>
      ) : (
        <>
          <span>🏭</span> 启动批量生成
        </>
      )}
    </button>
  );
}
