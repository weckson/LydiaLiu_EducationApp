// 内容引擎 v2 - 精修引擎
//
// 冠军稿通常不是完美的：裁判挑了毛病、质检器也列了问题。
// 精修阶段把这些反馈交回给原人设，要求"只改问题、保留灵魂"重写一版，
// 然后重新评分。精修版只有在分数更高时才会排到冠军位，否则作为参考保留。

import { engineChat } from "./providers";
import { getPersona, type PersonaKey } from "./personas";
import { ANTI_AI_RULES } from "./title-bank";
import type { GeneratedCandidate } from "./generation";
import type { ScoredCandidate } from "./scoring";

export async function refineCandidate(
  champion: ScoredCandidate,
  topic: string
): Promise<GeneratedCandidate | null> {
  const persona = getPersona(champion.personaKey as PersonaKey);

  const weakDims = Object.entries(champion.breakdown)
    .filter(([, v]) => v < 75)
    .map(([k, v]) => `${k}=${v}`);

  const feedback = [
    ...champion.notes.map((n) => `裁判：${n}`),
    ...champion.lint.issues.map((i) => `质检：${i}`),
    weakDims.length > 0 ? `低分维度：${weakDims.join("，")}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  if (!feedback.trim()) return null; // 无可改进项

  const systemPrompt = `${persona.dna}

${ANTI_AI_RULES}

## 你的任务：精修自己的稿子
这是你写的一篇帖子，在 ${champion.rank === 1 ? "本批" : ""}评审中排名第 ${champion.rank}（${champion.totalScore} 分）。
下面是评审意见。请**只针对问题修改**，保留原稿的人设语气、核心事实和打动人的部分。
- 违规承诺词必须删除
- 不要为了改而改，原稿好的句子原样保留
- 不要变长：字数控制在原稿 ±15% 以内

## 输出格式（分隔符一字不差）
---TITLE---
(主标题)
---TITLE_VARIANTS---
(备选1)
(备选2)
(备选3)
---CONTENT---
(正文)
---HASHTAGS---
#标签1
#标签2`;

  const userPrompt = `## 主题
${topic}

## 原稿标题
${champion.title}

## 原稿正文
${champion.content}

## 原稿标签
${champion.hashtags.join(" ")}

## 评审意见
${feedback}

请输出精修版。`;

  try {
    const result = await engineChat(
      "refiner",
      [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      3500
    );

    const raw = result.content;
    const title = /---TITLE---\s*([\s\S]*?)---TITLE_VARIANTS---/.exec(raw)?.[1]?.trim();
    const variants =
      /---TITLE_VARIANTS---\s*([\s\S]*?)---CONTENT---/.exec(raw)?.[1]
        ?.split("\n")
        .map((s) => s.trim())
        .filter((s) => s && !s.startsWith("#") && !s.startsWith("---"))
        .slice(0, 3) ?? [];
    const content = /---CONTENT---\s*([\s\S]*?)---HASHTAGS---/.exec(raw)?.[1]?.trim();
    const hashtags =
      /---HASHTAGS---\s*([\s\S]*)$/.exec(raw)?.[1]
        ?.split(/[\n\s]+/)
        .map((s) => s.trim())
        .filter((s) => s.startsWith("#") && s.length > 1)
        .slice(0, 14) ?? [];

    if (!title || !content) return null;

    return {
      personaKey: champion.personaKey,
      angle: `${champion.angle}·精修版`,
      model: result.modelId,
      title,
      titleVariants: variants,
      content,
      hashtags: hashtags.length > 0 ? hashtags : champion.hashtags,
      tokens: result.totalTokens,
    };
  } catch (e: any) {
    console.error("[engine] 精修失败:", e?.message);
    return null;
  }
}
