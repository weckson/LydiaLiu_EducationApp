// 内容引擎 - 多模型供应层
//
// 分工策略（交叉评审，防止模型自我偏好）：
// - DeepSeek V3 (deepseek-chat)：中文创作主力 —— 中文社媒文案能力最强 + 价格极低
// - OpenAI (gpt-5-nano / gpt-4o-mini)：评分裁判 + 兜底生成
// - OpenAI search-preview：实时热点抓取
//
// DeepSeek API 是 OpenAI 兼容格式：baseURL = https://api.deepseek.com
// 环境变量：
//   DEEPSEEK_API_KEY   - DeepSeek 平台 key（platform.deepseek.com）
//   DEEPSEEK_MODEL     - 默认 deepseek-chat（V3）
//   OPENAI_API_KEY     - 已有
//   OPENAI_CHAT_MODEL  - 已有

import { env } from "@/lib/settings";
import OpenAI from "openai";
import { aiFetch } from "@/lib/ai/native-fetch";

export type EngineModelRole = "creator" | "refiner" | "judge" | "director";

export type EngineChatResult = {
  content: string;
  totalTokens: number;
  modelId: string; // 实际使用的模型，写入 candidate 记录
};

// ════════════════════════════════════════════
// 客户端构造
// ════════════════════════════════════════════

function getDeepSeekClient(): { client: OpenAI; model: string } | null {
  const apiKey = env("DEEPSEEK_API_KEY");
  if (!apiKey) return null;
  return {
    client: new OpenAI({
    dangerouslyAllowBrowser: true,
    fetch: aiFetch as any,
      apiKey,
      baseURL: env("DEEPSEEK_BASE_URL") || "https://api.deepseek.com",
    }),
    model: env("DEEPSEEK_MODEL") || "deepseek-chat",
  };
}

function getOpenAIClient(): { client: OpenAI; model: string } {
  const apiKey = env("OPENAI_API_KEY");
  if (!apiKey) throw new Error("OPENAI_API_KEY 未设置");
  return {
    client: new OpenAI({
    dangerouslyAllowBrowser: true,
    fetch: aiFetch as any,
      apiKey,
      baseURL: env("OPENAI_BASE_URL") || undefined,
    }),
    model: env("OPENAI_CHAT_MODEL") || "gpt-5-nano",
  };
}

// ════════════════════════════════════════════
// v2：并发闸门 + 指数退避重试
// 12 稿全并发会触发 429 限流，这里限制同时在途请求数
// ════════════════════════════════════════════

const maxInFlight = () => Number(env("ENGINE_MAX_CONCURRENCY") || 4);
let inFlight = 0;
const waiters: Array<() => void> = [];

async function acquire(): Promise<void> {
  if (inFlight < maxInFlight()) {
    inFlight++;
    return;
  }
  await new Promise<void>((resolve) => waiters.push(resolve));
  inFlight++;
}

function release(): void {
  inFlight--;
  const next = waiters.shift();
  if (next) next();
}

function isRetryable(e: any): boolean {
  const status = e?.status ?? e?.response?.status;
  if (status === 429 || (status >= 500 && status < 600)) return true;
  const msg = String(e?.message ?? "");
  return /timeout|ECONNRESET|ETIMEDOUT|socket hang up|返回空内容/i.test(msg);
}

async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let lastErr: any;
  for (let i = 0; i < attempts; i++) {
    await acquire();
    try {
      return await fn();
    } catch (e: any) {
      lastErr = e;
      if (!isRetryable(e) || i === attempts - 1) throw e;
      const delay = 1500 * 2 ** i + Math.random() * 500;
      console.warn(`[engine] 可重试错误（${e?.status ?? e?.message}），${Math.round(delay)}ms 后第 ${i + 2} 次尝试`);
      await new Promise((r) => setTimeout(r, delay));
    } finally {
      release();
    }
  }
  throw lastErr;
}

// ════════════════════════════════════════════
// 统一 chat 入口
// ════════════════════════════════════════════

/**
 * 按角色路由到不同模型：
 * - creator：优先 DeepSeek（temperature 1.3，创意写作推荐值）；失败/无 key 回退 OpenAI
 * - judge：优先 OpenAI（交叉评审）；失败回退 DeepSeek（temperature 0.2）
 * - director：同 judge（需要稳定的结构化输出）
 */
export async function engineChat(
  role: EngineModelRole,
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
  maxTokens = 3000
): Promise<EngineChatResult> {
  if (role === "creator" || role === "refiner") {
    const ds = getDeepSeekClient();
    const temp = role === "creator" ? 1.3 : 0.9; // 精修要稳一点
    if (ds) {
      try {
        return await withRetry(() => callDeepSeek(ds, messages, maxTokens, temp));
      } catch (e: any) {
        console.error(`[engine] DeepSeek 失败，回退 OpenAI: ${e?.message}`);
      }
    }
    return withRetry(() => callOpenAI(messages, maxTokens));
  }

  // judge / director：OpenAI 优先
  try {
    return await withRetry(() => callOpenAI(messages, maxTokens));
  } catch (e: any) {
    console.error(`[engine] OpenAI 失败，回退 DeepSeek: ${e?.message}`);
    const ds = getDeepSeekClient();
    if (!ds) throw e;
    return withRetry(() => callDeepSeek(ds, messages, maxTokens, 0.2));
  }
}

async function callDeepSeek(
  ds: { client: OpenAI; model: string },
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
  maxTokens: number,
  temperature: number
): Promise<EngineChatResult> {
  const response = await ds.client.chat.completions.create({
    model: ds.model,
    messages,
    max_tokens: maxTokens,
    temperature,
  });
  const content = response.choices[0]?.message?.content ?? "";
  if (!content.trim()) {
    throw new Error("DeepSeek 返回空内容");
  }
  return {
    content,
    totalTokens: response.usage?.total_tokens ?? 0,
    modelId: ds.model,
  };
}

async function callOpenAI(
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
  maxTokens: number
): Promise<EngineChatResult> {
  const { client, model } = getOpenAIClient();
  const isReasoning =
    model.startsWith("gpt-5") ||
    model.startsWith("o1") ||
    model.startsWith("o3") ||
    model.startsWith("o4");

  const params: any = { model, messages };
  if (isReasoning) {
    params.max_completion_tokens = Math.max(maxTokens, 4000);
    params.reasoning_effort = "minimal";
  } else {
    params.max_tokens = maxTokens;
    params.temperature = 0.8;
  }

  const response = await client.chat.completions.create(params);
  const content = response.choices[0]?.message?.content ?? "";
  if (!content.trim()) {
    throw new Error(`OpenAI (${model}) 返回空内容`);
  }
  return {
    content,
    totalTokens: response.usage?.total_tokens ?? 0,
    modelId: model,
  };
}

// ════════════════════════════════════════════
// JSON 提取工具（引擎各模块共用）
// ════════════════════════════════════════════

export function extractJson<T>(raw: string): T | null {
  let cleaned = raw.trim();
  const codeBlock = /```(?:json)?\s*([\s\S]*?)```/.exec(cleaned);
  if (codeBlock) cleaned = codeBlock[1].trim();

  // 对象
  const oStart = cleaned.indexOf("{");
  const aStart = cleaned.indexOf("[");
  let start = -1;
  let endChar = "}";
  if (oStart !== -1 && (aStart === -1 || oStart < aStart)) {
    start = oStart;
    endChar = "}";
  } else if (aStart !== -1) {
    start = aStart;
    endChar = "]";
  }
  if (start === -1) return null;
  const end = cleaned.lastIndexOf(endChar);
  if (end === -1 || end <= start) return null;

  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}
