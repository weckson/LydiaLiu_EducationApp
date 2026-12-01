"use server";

// 内容引擎 - Server Actions
//
// 关键设计：流水线耗时 1.5-3 分钟，不能让 HTTP 请求干等。
// createEngineRun 创建记录后【异步触发】流水线（不 await），
// 立即 redirect 到结果页，结果页 5 秒轮询刷新直到 DONE。

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "./db";
import { runPipeline, type PipelineInput } from "./engine/pipeline";
import type { PersonaKey } from "./engine/personas";

export async function createEngineRun(formData: FormData) {
  const topic = String(formData.get("topic") ?? "").trim();
  if (!topic) throw new Error("请输入主题");

  const audienceKey = String(formData.get("audienceKey") ?? "").trim() || null;
  const scenario = String(formData.get("scenario") ?? "").trim() || null;
  const candidateCount = clampCount(Number(formData.get("candidateCount") ?? 6));
  const useTrends = String(formData.get("useTrends") ?? "") === "on";
  const extraInstructions =
    String(formData.get("extraInstructions") ?? "").trim() || null;

  // 人设多选（checkbox 同名多值）
  const personaKeys = formData
    .getAll("personaKeys")
    .map(String)
    .filter(Boolean) as PersonaKey[];

  const run = await prisma.engineRun.create({
    data: {
      topic,
      audienceKey,
      personaKeys: personaKeys.length > 0 ? JSON.stringify(personaKeys) : null,
      candidateCount,
      useTrends,
      scenario,
      extraInstructions,
      status: "PROCESSING",
      statusDetail: "排队中...",
    },
  });

  const input: PipelineInput = {
    topic,
    audienceKey,
    personaKeys: personaKeys.length > 0 ? personaKeys : null,
    candidateCount,
    useTrends,
    scenario,
    extraInstructions,
  };

  // 🔑 异步触发，不阻塞响应（pm2 长驻进程下 detached promise 会继续执行）
  runPipeline(run.id, input).catch((err) => {
    console.error("[engine-actions] pipeline crash:", err);
  });

  revalidatePath("/engine");
  redirect(`/engine/${run.id}`);
}

export async function deleteEngineRun(id: string) {
  await prisma.engineRun.delete({ where: { id } });
  revalidatePath("/engine");
  redirect("/engine");
}

/** 重跑：复制配置新建一个 run */
export async function rerunEngine(id: string) {
  const old = await prisma.engineRun.findUnique({ where: { id } });
  if (!old) return;

  const run = await prisma.engineRun.create({
    data: {
      topic: old.topic,
      audienceKey: old.audienceKey,
      personaKeys: old.personaKeys,
      candidateCount: old.candidateCount,
      useTrends: old.useTrends,
      scenario: old.scenario,
      extraInstructions: old.extraInstructions,
      status: "PROCESSING",
      statusDetail: "排队中...",
    },
  });

  let personaKeys: PersonaKey[] | null = null;
  try {
    const parsed = JSON.parse(old.personaKeys ?? "null");
    if (Array.isArray(parsed) && parsed.length > 0) personaKeys = parsed;
  } catch {}

  runPipeline(run.id, {
    topic: old.topic,
    audienceKey: old.audienceKey,
    personaKeys,
    candidateCount: old.candidateCount,
    useTrends: old.useTrends,
    scenario: old.scenario,
    extraInstructions: old.extraInstructions,
  }).catch((err) => console.error("[engine-actions] rerun crash:", err));

  revalidatePath("/engine");
  redirect(`/engine/${run.id}`);
}

function clampCount(n: number): number {
  if (!Number.isFinite(n)) return 6;
  if (n <= 6) return 6;
  if (n <= 9) return 9;
  return 12;
}
