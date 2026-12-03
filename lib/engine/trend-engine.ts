// 内容引擎 - 热点引擎
//
// 职责：
// 1. 实时抓取近 7 天澳洲留学/移民的政策动态、热门事件、社媒爆点
// 2. 抓取结果存入 TrendTopic 热点池（72 小时有效），同一时间窗口内复用
// 3. 生成时把热点摘要注入 prompt，让内容自带"刚刚发生"的新鲜感

import { env } from "@/lib/settings";
import OpenAI from "openai";
import { aiFetch } from "@/lib/ai/native-fetch";
import { prisma } from "../db";

const TREND_TTL_HOURS = 72;

export type TrendContext = {
  summary: string; // 注入 prompt 的热点摘要
  sources: string[]; // 引用 URL
  fromCache: boolean;
};

/**
 * 获取当前热点上下文（带池化缓存）
 * @param topic 本次生成的主题，用于定向补充搜索
 */
export async function getTrendContext(topic: string): Promise<TrendContext> {
  // 1. 先看热点池里有没有未过期的总体热点
  const pooled = await prisma.trendTopic.findMany({
    where: { expiresAt: { gt: new Date() } },
    orderBy: { heat: "desc" },
    take: 8,
  });

  let generalSummary = "";
  let sources: string[] = [];
  let fromCache = false;

  if (pooled.length >= 3) {
    // 池子够新鲜，直接用
    fromCache = true;
    generalSummary = pooled
      .map((t, i) => `${i + 1}. 【${t.category ?? "动态"}·热度${t.heat}】${t.title}\n   ${t.summary}`)
      .join("\n");
    for (const t of pooled) {
      try {
        const s = JSON.parse(t.sources ?? "[]");
        if (Array.isArray(s)) sources.push(...s);
      } catch {}
    }
  } else {
    // 池子空了/过期了，抓一次总体热点并入池
    const fresh = await fetchGeneralTrends();
    generalSummary = fresh.summary;
    sources = fresh.sources;
    await saveTrendsToPool(fresh.items);
  }

  // 2. 针对本次主题做一次定向搜索（轻量）
  const topical = await fetchTopicalTrend(topic).catch(() => null);

  const summary = [
    generalSummary ? `【近期澳洲留学移民热点动态】\n${generalSummary}` : "",
    topical?.content
      ? `【与本主题直接相关的最新信息】\n${topical.content}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  if (topical?.sources) sources.push(...topical.sources);

  return {
    summary: summary || "（本次未获取到实时热点，基于既有知识创作）",
    sources: Array.from(new Set(sources)).slice(0, 15),
    fromCache,
  };
}

// ════════════════════════════════════════════
// 总体热点抓取（入池）
// ════════════════════════════════════════════

type FreshTrends = {
  summary: string;
  sources: string[];
  items: Array<{ title: string; summary: string; category: string; heat: number; sources: string[] }>;
};

async function fetchGeneralTrends(): Promise<FreshTrends> {
  const result = await searchWeb(
    `过去 7 天澳大利亚留学和移民领域发生了哪些重要变化和热门话题？包括：Home Affairs 政策更新、签证配额/费用变化、州担保动态、小红书和华人社区正在热议的相关话题。请列出 5-8 条，每条包含：标题、一句话摘要、类别（政策/费用/州担保/社区热议）、热度估计(1-100)。`
  );

  // 让同一个返回再被解析为结构化条目（简单行解析，失败就整体作为 summary）
  const items: FreshTrends["items"] = [];
  const lines = result.content.split("\n").filter((l) => l.trim());
  let current: any = null;
  for (const line of lines) {
    const m = /^\s*\d+[.、]\s*(.+)/.exec(line);
    if (m) {
      if (current) items.push(current);
      current = { title: m[1].slice(0, 120), summary: "", category: "动态", heat: 60, sources: result.sources.slice(0, 3) };
    } else if (current) {
      current.summary += line.trim() + " ";
      if (/政策/.test(line)) current.category = "政策";
      else if (/费用|涨价|价格/.test(line)) current.category = "费用";
      else if (/州担|配额/.test(line)) current.category = "州担保";
      else if (/热议|讨论|社区/.test(line)) current.category = "社区热议";
      const heatMatch = /热度[：:]?\s*(\d+)/.exec(line);
      if (heatMatch) current.heat = Math.min(100, parseInt(heatMatch[1], 10));
    }
  }
  if (current) items.push(current);

  return {
    summary: result.content,
    sources: result.sources,
    items: items.slice(0, 8).map((it) => ({ ...it, summary: it.summary.trim().slice(0, 500) })),
  };
}

async function saveTrendsToPool(
  items: FreshTrends["items"]
): Promise<void> {
  if (items.length === 0) return;
  const expiresAt = new Date(Date.now() + TREND_TTL_HOURS * 3600 * 1000);
  // 清理过期 + 写入新热点
  await prisma.trendTopic.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  for (const it of items) {
    await prisma.trendTopic.create({
      data: {
        title: it.title,
        summary: it.summary || it.title,
        category: it.category,
        heat: it.heat,
        sources: JSON.stringify(it.sources ?? []),
        expiresAt,
      },
    });
  }
}

// ════════════════════════════════════════════
// 定向主题搜索
// ════════════════════════════════════════════

async function fetchTopicalTrend(
  topic: string
): Promise<{ content: string; sources: string[] }> {
  const result = await searchWeb(
    `关于「${topic}」的最新官方信息和数据（澳大利亚留学/移民语境）：最近 30 天有什么新进展？关键数字（费用/分数/日期/配额）是什么？小红书等社媒上大家在讨论它的什么角度？简洁列出，控制在 400 字内。`
  );
  return result;
}

// ════════════════════════════════════════════
// 底层 web search
// ════════════════════════════════════════════

async function searchWeb(
  query: string
): Promise<{ content: string; sources: string[] }> {
  const apiKey = env("OPENAI_API_KEY");
  if (!apiKey) throw new Error("OPENAI_API_KEY 未设置");

  const client = new OpenAI({
    dangerouslyAllowBrowser: true,
    fetch: aiFetch as any,
    apiKey,
    baseURL: env("OPENAI_BASE_URL") || undefined,
  });
  const model = env("OPENAI_SEARCH_MODEL") || "gpt-4o-mini-search-preview";

  const response = await client.chat.completions.create({
    model,
    messages: [
      {
        role: "system",
        content:
          "你是澳洲留学移民领域的资讯研究员。用 web 搜索回答，优先官方来源（immi.homeaffairs.gov.au、州政府移民官网）和近期中文社媒动态。中文回答，重事实重数字。",
      },
      { role: "user", content: query },
    ],
    max_tokens: 1800,
  } as any);

  const content = response.choices[0]?.message?.content ?? "";
  const annotations = (response.choices[0]?.message as any)?.annotations ?? [];
  const sources: string[] = annotations
    .filter((a: any) => a.type === "url_citation")
    .map((a: any) => a.url_citation?.url)
    .filter(Boolean);

  return { content, sources: Array.from(new Set(sources)) };
}
