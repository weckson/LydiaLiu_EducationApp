// 内容引擎 - 流水线编排器
//
// 完整流程（全异步，前端通过 status 轮询进度）：
// PROCESSING → 抓热点 → GENERATING（批量生成）→ SCORING（评分排名）→ 配图 → DONE
//
// 单次运行预估：
// - 6 稿：~90 秒，成本 ~¥0.5
// - 9 稿：~2 分钟，成本 ~¥0.8
// - 12 稿：~2.5 分钟，成本 ~¥1.0

import { prisma } from "../db";
import { getTrendContext } from "./trend-engine";
import { buildMatrix, generateAll } from "./generation";
import { scoreAll, scoreCandidate, rankCandidates } from "./scoring";
import { refineCandidate } from "./refiner";
import { generateImageBriefs } from "./image-director";
import type { PersonaKey } from "./personas";

/**
 * 僵尸批次清理：pm2 重启/服务器宕机会中断后台流水线，
 * 留下永远"进行中"的记录。超过 15 分钟未完成的标为失败。
 */
export async function failStaleRuns(): Promise<number> {
  const cutoff = new Date(Date.now() - 15 * 60 * 1000);
  const result = await prisma.engineRun.updateMany({
    where: {
      status: { in: ["PROCESSING", "GENERATING", "SCORING"] },
      updatedAt: { lt: cutoff },
    },
    data: {
      status: "FAILED",
      errorMessage: "流水线被中断（服务器重启或超时），请点重试",
    },
  });
  return result.count;
}

export type PipelineInput = {
  topic: string;
  audienceKey?: string | null;
  personaKeys?: PersonaKey[] | null;
  candidateCount: number;
  useTrends: boolean;
  scenario?: string | null;
  extraInstructions?: string | null;
};

/**
 * 执行完整流水线（异步调用，调用方不等待）
 */
export async function runPipeline(
  runId: string,
  input: PipelineInput
): Promise<void> {
  const update = (data: any) =>
    prisma.engineRun.update({ where: { id: runId }, data }).catch(() => {});

  let totalTokens = 0;

  try {
    // ── 阶段 1：热点抓取 ──
    let trendContext = "";
    let trendSources: string[] = [];
    if (input.useTrends) {
      await update({ statusDetail: "正在抓取实时热点..." });
      try {
        const trends = await getTrendContext(input.topic);
        trendContext = trends.summary;
        trendSources = trends.sources;
        await update({
          trendContext: trendContext.slice(0, 8000),
          trendSources: JSON.stringify(trendSources),
        });
      } catch (e: any) {
        console.error("[pipeline] 热点抓取失败（继续无热点生成）:", e?.message);
      }
    }

    // ── 阶段 2：批量生成 ──
    await update({
      status: "GENERATING",
      statusDetail: `正在生成 ${input.candidateCount} 个候选稿...`,
    });

    const tasks = buildMatrix(
      input.candidateCount,
      input.personaKeys ?? null,
      input.topic
    );

    const generated = await generateAll(tasks, {
      topic: input.topic,
      audienceKey: input.audienceKey,
      scenario: input.scenario,
      trendContext,
      extraInstructions: input.extraInstructions,
      onProgress: (done, total) =>
        update({ statusDetail: `已生成 ${done}/${total} 稿` }),
    });

    if (generated.length === 0) {
      throw new Error("所有候选稿生成失败，请检查 DeepSeek/OpenAI API key");
    }
    totalTokens += generated.reduce((s, g) => s + g.tokens, 0);

    // ── 阶段 3：评分排名 ──
    await update({
      status: "SCORING",
      statusDetail: `正在评审 ${generated.length} 个候选稿...`,
    });

    let scored = await scoreAll(generated, input.topic, (done, total) =>
      update({ statusDetail: `已评审 ${done}/${total} 稿` })
    );

    // ── 阶段 3.5（v2）：冠军稿精修 + 复评 ──
    await update({ statusDetail: "冠军稿精修中..." });
    const refined = await refineCandidate(scored[0], input.topic);
    if (refined) {
      totalTokens += refined.tokens;
      const refinedScored = await scoreCandidate(refined, input.topic);
      refinedScored.isRefined = true;
      scored = rankCandidates([...scored, refinedScored]);
      const delta = refinedScored.totalScore - scored.find((s) => !s.isRefined)!.totalScore;
      console.log(`[pipeline] 精修版 ${refinedScored.totalScore} 分（较原冠军 ${delta >= 0 ? "+" : ""}${delta.toFixed(1)}）`);
    }

    // ── 阶段 4：Top 3 配图方案 ──
    await update({ statusDetail: "正在为 Top 3 生成配图方案..." });
    const top3 = scored.slice(0, 3);
    const briefs = await generateImageBriefs(top3, input.topic);

    // ── 阶段 5：落库 ──
    await update({ statusDetail: "保存结果..." });
    for (const c of scored) {
      const briefKey = c.personaKey + "|" + c.angle + "|" + c.title;
      const brief = briefs.get(briefKey);
      await prisma.engineCandidate.create({
        data: {
          runId,
          personaKey: c.personaKey,
          angle: c.angle,
          model: c.model,
          title: c.title,
          titleVariants: JSON.stringify(c.titleVariants),
          content: c.content,
          hashtags: JSON.stringify(c.hashtags),
          totalScore: c.totalScore,
          scoreBreakdown: JSON.stringify(c.breakdown),
          judgeVerdict: c.verdict,
          judgeNotes: JSON.stringify(c.notes),
          rank: c.rank,
          imageBrief: brief ? JSON.stringify(brief) : null,
          lintScore: c.lint.authenticity,
          lintIssues: JSON.stringify(c.lint.issues),
          isRefined: c.isRefined ?? false,
        },
      });
    }

    await update({
      status: "DONE",
      statusDetail: `完成：${scored.length} 稿已排名`,
      tokensUsed: totalTokens,
    });
    console.log(`[pipeline] ✅ Run ${runId} 完成，${scored.length} 稿`);
  } catch (err: any) {
    console.error(`[pipeline] ❌ Run ${runId} 失败:`, err);
    await update({
      status: "FAILED",
      errorMessage: err?.message ?? String(err),
    });
  }
}
