// 内容引擎 - 生成引擎
//
// 矩阵式批量生成：人设 × 切入角度 = N 个候选稿，全部并发。
// 主力模型 DeepSeek V3（中文创作 + 便宜），失败自动回退 OpenAI。

import { engineChat } from "./providers";
import { getPersona, autoPickPersonas, type Persona, type PersonaKey } from "./personas";
import { sampleFormulas, ANTI_AI_RULES, SCENARIOS } from "./title-bank";
import { getAudience } from "./audiences";
import { retrieve } from "../ai/rag";

export type GenerationTask = {
  persona: Persona;
  angle: string;
};

export type GeneratedCandidate = {
  personaKey: PersonaKey;
  angle: string;
  model: string;
  title: string;
  titleVariants: string[];
  content: string;
  hashtags: string[];
  tokens: number;
};

// 通用切入角度池（人设的 bestAngles 优先，再从这里补）
const ANGLE_POOL = [
  "焦虑紧迫",
  "干货科普",
  "真实案例",
  "争议反差",
  "避坑警告",
  "情感共鸣",
  "对比分析",
  "内部爆料",
];

/**
 * 构建生成矩阵：根据候选数量分配 人设 × 角度
 */
export function buildMatrix(
  candidateCount: number,
  selectedPersonaKeys: PersonaKey[] | null,
  topic: string
): GenerationTask[] {
  // 每个人设出 2-3 稿，所以人设数量 = ceil(count / 2~3)
  const personaCount = candidateCount <= 6 ? 3 : candidateCount <= 9 ? 3 : 4;
  const personas =
    selectedPersonaKeys && selectedPersonaKeys.length > 0
      ? selectedPersonaKeys.map(getPersona)
      : autoPickPersonas(topic, personaCount);

  const tasks: GenerationTask[] = [];
  let i = 0;
  while (tasks.length < candidateCount) {
    const persona = personas[i % personas.length];
    // 优先用人设擅长的角度，用完再从池子补
    const usedAngles = tasks
      .filter((t) => t.persona.key === persona.key)
      .map((t) => t.angle);
    const candidates = [
      ...persona.bestAngles.filter((a) => !usedAngles.includes(a)),
      ...ANGLE_POOL.filter(
        (a) => !usedAngles.includes(a) && !persona.bestAngles.includes(a)
      ),
    ];
    const angle = candidates[0] ?? ANGLE_POOL[tasks.length % ANGLE_POOL.length];
    tasks.push({ persona, angle });
    i++;
  }
  return tasks;
}

/**
 * 并发执行所有生成任务
 */
export async function generateAll(
  tasks: GenerationTask[],
  ctx: {
    topic: string;
    audienceKey?: string | null;
    scenario?: string | null;
    trendContext?: string;
    extraInstructions?: string | null;
    onProgress?: (done: number, total: number) => void;
  }
): Promise<GeneratedCandidate[]> {
  // RAG 一次检索，所有任务共享（省费用）
  let ragContext = "";
  try {
    const retrieved = await retrieve(ctx.topic, { topK: 2 });
    ragContext = retrieved
      .map((r) => `《${r.title}》\n${r.contentMd.slice(0, 1200)}`)
      .join("\n\n");
  } catch {}

  let done = 0;
  const results = await Promise.all(
    tasks.map(async (task) => {
      try {
        const result = await generateOne(task, { ...ctx, ragContext });
        done++;
        ctx.onProgress?.(done, tasks.length);
        return result;
      } catch (e: any) {
        console.error(
          `[engine] 候选生成失败 ${task.persona.key}/${task.angle}:`,
          e?.message
        );
        done++;
        ctx.onProgress?.(done, tasks.length);
        return null;
      }
    })
  );

  return results.filter((r): r is GeneratedCandidate => r !== null);
}

// ════════════════════════════════════════════
// 单稿生成
// ════════════════════════════════════════════

async function generateOne(
  task: GenerationTask,
  ctx: {
    topic: string;
    audienceKey?: string | null;
    scenario?: string | null;
    trendContext?: string;
    ragContext?: string;
    extraInstructions?: string | null;
  }
): Promise<GeneratedCandidate> {
  const audience = ctx.audienceKey ? getAudience(ctx.audienceKey) : null;
  const scenario = ctx.scenario ? SCENARIOS[ctx.scenario] : null;
  const formulas = sampleFormulas(8);

  const systemPrompt = `${task.persona.dna}

## 本次创作的切入角度
${task.angle} —— 整篇内容要贯彻这个角度的情绪和结构逻辑。

${ANTI_AI_RULES}

## 可参考的标题公式（选 1 个结构改编，别照抄）
${formulas.map((f, i) => `${i + 1}. ${f}`).join("\n")}

## 输出格式（严格遵守，分隔符必须一字不差）

---TITLE---
(主标题)
---TITLE_VARIANTS---
(备选1)
(备选2)
(备选3)
---CONTENT---
(正文，按你的人设和角度写，350-700字)
---HASHTAGS---
#标签1
#标签2
(8-12个)`;

  const userPrompt = `## 主题
${ctx.topic}

${audience ? `## 这篇是写给 TA 看的（精准画像）\n${audience.profile}\n` : ""}
${scenario ? `## 阅读场景\n${scenario.hint}\n` : ""}
${ctx.trendContext ? `## 实时热点参考（让内容有"刚发生"的新鲜感，但只用与主题相关的）\n${ctx.trendContext.slice(0, 2500)}\n` : ""}
${ctx.ragContext ? `## 专业知识参考（数字和政策必须以此为准，不许编造）\n${ctx.ragContext}\n` : ""}
${ctx.extraInstructions ? `## 客户额外要求\n${ctx.extraInstructions}\n` : ""}

现在，以你的人设身份写这篇帖子。记住：你不是 AI，你是一个真实的人在分享。`;

  const result = await engineChat(
    "creator",
    [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    3500
  );

  const parsed = parseGenerated(result.content);
  return {
    personaKey: task.persona.key,
    angle: task.angle,
    model: result.modelId,
    title: parsed.title || `${ctx.topic}（${task.persona.name}稿）`,
    titleVariants: parsed.titleVariants,
    content: parsed.content || result.content,
    hashtags: parsed.hashtags,
    tokens: result.totalTokens,
  };
}

function parseGenerated(raw: string): {
  title: string;
  titleVariants: string[];
  content: string;
  hashtags: string[];
} {
  const titleMatch = /---TITLE---\s*([\s\S]*?)---TITLE_VARIANTS---/.exec(raw);
  const variantsMatch = /---TITLE_VARIANTS---\s*([\s\S]*?)---CONTENT---/.exec(raw);
  const contentMatch = /---CONTENT---\s*([\s\S]*?)---HASHTAGS---/.exec(raw);
  const hashtagsMatch = /---HASHTAGS---\s*([\s\S]*)$/.exec(raw);

  const title = titleMatch?.[1]?.trim() ?? "";
  const titleVariants =
    variantsMatch?.[1]
      ?.split("\n")
      .map((s) => s.trim())
      .filter((s) => s && !s.startsWith("#") && !s.startsWith("---"))
      .slice(0, 3) ?? [];
  const content = contentMatch?.[1]?.trim() ?? "";
  const hashtags =
    hashtagsMatch?.[1]
      ?.split(/[\n\s]+/)
      .map((s) => s.trim())
      .filter((s) => s.startsWith("#") && s.length > 1)
      .slice(0, 14) ?? [];

  return { title, titleVariants, content, hashtags };
}
