// 内容引擎 - 评分引擎
//
// 交叉评审设计：DeepSeek 生成 → OpenAI 评分（不同模型当裁判，避免自我偏好）。
// 6 维度加权评分，每个候选独立评（并发），最后归一化排名。
//
// 维度与权重：
//   钩子力 hook          20%  - 标题+首句能否3秒抓住人
//   真人感 authenticity  20%  - 像不像真人写的（去AI化程度）
//   时效性 topicality    15%  - 是否扣住当下热点/最新政策
//   信息价值 value       15%  - 干货密度、数字准确性
//   互动潜力 engagement  15%  - 会不会引发评论/收藏/转发
//   合规准确 accuracy    15%  - 政策数字是否可靠、有无过度承诺

import { engineChat, extractJson } from "./providers";
import { lintCandidate, type LintResult } from "./lint";
import type { GeneratedCandidate } from "./generation";

export type ScoreBreakdown = {
  hook: number;
  authenticity: number;
  topicality: number;
  value: number;
  engagement: number;
  accuracy: number;
};

export type ScoredCandidate = GeneratedCandidate & {
  totalScore: number;
  breakdown: ScoreBreakdown;
  verdict: string;
  notes: string[];
  rank: number;
  lint: LintResult;
  isRefined?: boolean;
};

const WEIGHTS: Record<keyof ScoreBreakdown, number> = {
  hook: 0.2,
  authenticity: 0.2,
  topicality: 0.15,
  value: 0.15,
  engagement: 0.15,
  accuracy: 0.15,
};

const JUDGE_SYSTEM = `你是小红书内容质量评审专家，专精澳洲留学移民垂类。你见过上千篇爆款和扑街的帖子，评分严格、毒舌但公正。

对给定的帖子按以下 6 个维度打分（每个 0-100，请拉开区分度，不要都给 70-80）：

1. **hook 钩子力**：标题是否让人想点？首句能否 3 秒留住人？有无具体数字/悬念/反差？
   - 90+：看到必点的程度；70-89：不错；50-69：平庸；<50：划走
2. **authenticity 真人感**：像不像一个真实的人写的？
   - 检查 AI 痕迹：工整三段式、书面语、完美排比、「综上所述」类词汇 → 重扣分
   - 有生活细节、口语打断、节奏不均 → 加分
3. **topicality 时效性**：是否扣住了当下的政策动态/时间点？泛泛而谈的常青内容给低分
4. **value 信息价值**：读者能带走什么？具体数字、可执行步骤、独家视角
5. **engagement 互动潜力**：有没有让人想评论/收藏/转发的设计？争议点、提问、收藏价值
6. **accuracy 合规准确**：政策数字是否可信？是否有「包过」类违规承诺？是否标注了信息时效？

输出严格 JSON（不要任何其他文字）：
{
  "hook": 85,
  "authenticity": 72,
  "topicality": 90,
  "value": 78,
  "engagement": 80,
  "accuracy": 88,
  "verdict": "一句话总评（毒舌但中肯，30字内）",
  "notes": ["改进建议1", "改进建议2", "改进建议3"]
}`;

/**
 * 并发为所有候选评分，返回带排名的结果
 */
export async function scoreAll(
  candidates: GeneratedCandidate[],
  topic: string,
  onProgress?: (done: number, total: number) => void
): Promise<ScoredCandidate[]> {
  let done = 0;

  const scored = await Promise.all(
    candidates.map(async (c) => {
      const s = await scoreCandidate(c, topic);
      done++;
      onProgress?.(done, candidates.length);
      return s;
    })
  );

  return rankCandidates(scored);
}

/** 按总分排序并写入名次 */
export function rankCandidates(list: ScoredCandidate[]): ScoredCandidate[] {
  list.sort((a, b) => b.totalScore - a.totalScore);
  list.forEach((s, i) => (s.rank = i + 1));
  return list;
}

/**
 * 单稿评分 = LLM 裁判 + 确定性质检融合
 * - 真人感：裁判 60% + 质检 40%
 * - 合规：命中违规承诺词，accuracy 封顶 40
 */
export async function scoreCandidate(
  c: GeneratedCandidate,
  topic: string
): Promise<ScoredCandidate> {
  const lint = lintCandidate(c.title, c.content, c.hashtags);

  const result = await scoreOne(c, topic).catch((e) => {
    console.error(`[engine] 评分失败 ${c.personaKey}:`, e?.message);
    return null;
  });

  const judged: ScoreBreakdown = result?.breakdown ?? {
    hook: 50, authenticity: 50, topicality: 50,
    value: 50, engagement: 50, accuracy: 50,
  };

  const breakdown: ScoreBreakdown = {
    ...judged,
    authenticity: Math.round(judged.authenticity * 0.6 + lint.authenticity * 0.4),
    accuracy:
      lint.complianceViolations.length > 0
        ? Math.min(judged.accuracy, 40)
        : judged.accuracy,
  };

  return {
    ...c,
    totalScore: computeTotal(breakdown),
    breakdown,
    verdict: result?.verdict ?? "（裁判评分失败，仅用质检分 + 默认分）",
    notes: result?.notes ?? [],
    rank: 0,
    lint,
  };
}

async function scoreOne(
  c: GeneratedCandidate,
  topic: string
): Promise<{ breakdown: ScoreBreakdown; verdict: string; notes: string[] }> {
  const userPrompt = `## 评审对象

主题：${topic}
人设：${c.personaKey}（角度：${c.angle}）

标题：${c.title}

正文：
${c.content}

Hashtags: ${c.hashtags.join(" ")}

请按 6 维度严格评分，输出 JSON。`;

  const result = await engineChat(
    "judge",
    [
      { role: "system", content: JUDGE_SYSTEM },
      { role: "user", content: userPrompt },
    ],
    1200
  );

  const parsed = extractJson<any>(result.content);
  if (!parsed) throw new Error("评分 JSON 解析失败");

  const clamp = (n: any) => Math.max(0, Math.min(100, Number(n) || 50));
  return {
    breakdown: {
      hook: clamp(parsed.hook),
      authenticity: clamp(parsed.authenticity),
      topicality: clamp(parsed.topicality),
      value: clamp(parsed.value),
      engagement: clamp(parsed.engagement),
      accuracy: clamp(parsed.accuracy),
    },
    verdict: String(parsed.verdict ?? ""),
    notes: Array.isArray(parsed.notes) ? parsed.notes.map(String).slice(0, 5) : [],
  };
}

function computeTotal(b: ScoreBreakdown): number {
  const total =
    b.hook * WEIGHTS.hook +
    b.authenticity * WEIGHTS.authenticity +
    b.topicality * WEIGHTS.topicality +
    b.value * WEIGHTS.value +
    b.engagement * WEIGHTS.engagement +
    b.accuracy * WEIGHTS.accuracy;
  return Math.round(total * 10) / 10;
}
