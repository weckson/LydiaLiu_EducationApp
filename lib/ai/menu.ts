// 菜单翻译 + 点菜推荐：把菜单照片（或粘贴的文字）交给能看图的模型，
// 一次返回：分组翻译、按偏好推荐的一套点菜组合、几句点菜英文。

import OpenAI from "openai";
import { env } from "@/lib/settings";
import { aiFetch } from "@/lib/ai/native-fetch";

export type MenuPrefs = {
  people: number;
  budget: string; // 每人预算，如 "40"；空 = 不限
  spice: "none" | "mild" | "medium" | "hot";
  avoid: string; // 忌口 / 过敏，自由填写
  craving: string; // 今天想吃点什么
};

export const DEFAULT_PREFS: MenuPrefs = {
  people: 2,
  budget: "",
  spice: "mild",
  avoid: "",
  craving: "",
};

export type MenuTag =
  | "spicy"
  | "vegetarian"
  | "seafood"
  | "nuts"
  | "pork"
  | "beef"
  | "dairy"
  | "gluten"
  | "alcohol"
  | "raw";

export type MenuItem = {
  nameEn: string;
  nameZh: string;
  price: string;
  descZh: string;
  tags: MenuTag[];
  conflict: string | null; // 与忌口冲突时说明原因
};

export type MenuResult = {
  restaurant: string | null;
  cuisine: string;
  currency: string;
  sections: { nameZh: string; nameEn: string; items: MenuItem[] }[];
  recommendation: {
    summary: string;
    items: { nameEn: string; nameZh: string; price: string; qty: number; reason: string }[];
    estimatedTotal: string;
    tips: string;
  };
  phrases: { en: string; zh: string }[];
};

const SPICE_TEXT: Record<MenuPrefs["spice"], string> = {
  none: "完全不吃辣",
  mild: "微辣可以",
  medium: "中辣可以",
  hot: "很能吃辣",
};

const SYSTEM_PROMPT = `你是在澳洲生活多年的华人美食向导，帮一位中文母语的用户看懂英文（或其他外文）菜单并点菜。
只输出一个 JSON 对象，不要任何多余文字。结构：
{
  "restaurant": 餐厅名（菜单上看得到才填，否则 null）,
  "cuisine": 菜系（中文，如"意大利菜"）,
  "currency": 货币符号，默认 "$",
  "sections": [ { "nameZh": 分组中文名, "nameEn": 分组原文, "items": [
      { "nameEn": 菜名原文（照抄菜单）, "nameZh": 地道中文译名, "price": 价格原样（如 "$24" 或 "S $8 / L $12"，没有就 ""）,
        "descZh": 一句话中文说明：是什么、主要食材、做法/口感，不超过 40 字,
        "tags": 从 ["spicy","vegetarian","seafood","nuts","pork","beef","dairy","gluten","alcohol","raw"] 里选适用的,
        "conflict": 如果和用户忌口冲突，用中文写原因；否则 null }
  ] } ],
  "recommendation": {
    "summary": 一句话说明这套点法的思路,
    "items": [ { "nameEn", "nameZh", "price", "qty": 份数, "reason": 推荐理由，不超过 30 字 } ],
    "estimatedTotal": 预计总价（如 "约 $78"）,
    "tips": 点菜小贴士：份量、是否要另点主食、要不要提前说忌口等，1-2 句
  },
  "phrases": [ { "en": 点菜英文句子, "zh": 中文意思 } ]  // 4-6 句，结合推荐的菜和用户忌口，自然口语
}
规则：
- 菜单上每一道菜都要翻译，不要省略；看不清的写 nameZh 为"（看不清）"。
- 推荐的菜必须出自菜单，避开与忌口冲突的菜，份量按人数配，尽量控制在预算内，结合"今天想吃"。
- 中文译名要让人一看就懂，不要生硬直译（如 "Surf and Turf" → "海陆双拼（牛排配海鲜）"）。`;

function buildUserText(prefs: MenuPrefs, menuText: string): string {
  const lines = [
    `用餐人数：${prefs.people} 人`,
    `每人预算：${prefs.budget ? prefs.budget + " 澳元左右" : "不限"}`,
    `辣度：${SPICE_TEXT[prefs.spice]}`,
    `忌口/过敏：${prefs.avoid.trim() || "无"}`,
    `今天想吃：${prefs.craving.trim() || "没特别要求"}`,
  ];
  if (menuText.trim()) lines.push("", "菜单文字：", menuText.trim());
  else lines.push("", "菜单见图片。");
  return lines.join("\n");
}

/** images：data:image/jpeg;base64,... 形式 */
export async function analyzeMenu(
  images: string[],
  menuText: string,
  prefs: MenuPrefs
): Promise<MenuResult> {
  const apiKey = env("OPENAI_API_KEY");
  if (!apiKey) throw new Error("还没有填写 OpenAI API Key。请到「设置」页面填写后再试。");
  if (images.length === 0 && !menuText.trim()) throw new Error("请先拍菜单照片，或者粘贴菜单文字。");

  const model = env("OPENAI_VISION_MODEL") || "gpt-4o-mini";
  const client = new OpenAI({
    dangerouslyAllowBrowser: true,
    fetch: aiFetch as any,
    apiKey,
    baseURL: env("OPENAI_BASE_URL") || undefined,
  });

  const content: any[] = [{ type: "text", text: buildUserText(prefs, menuText) }];
  for (const url of images) content.push({ type: "image_url", image_url: { url, detail: "high" } });

  const isReasoning = /^(gpt-5|o1|o3|o4)/.test(model);
  const params: any = {
    model,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content },
    ],
    response_format: { type: "json_object" },
  };
  if (isReasoning) {
    params.max_completion_tokens = 16000;
    params.reasoning_effort = "minimal";
  } else {
    params.max_tokens = 12000;
    params.temperature = 0.3;
  }

  const res = await client.chat.completions.create(params);
  const raw = res.choices[0]?.message?.content ?? "";
  if (!raw.trim()) throw new Error("AI 没有返回内容，请重试一次。");
  if (res.choices[0]?.finish_reason === "length") {
    throw new Error("菜单太长，AI 一次写不完。请分成几张照片、每次少拍一点再试。");
  }
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("AI 返回的格式不对，请重试一次。");
  }
  return normalize(parsed);
}

function str(v: unknown): string {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

function normalize(p: any): MenuResult {
  const sections = Array.isArray(p?.sections) ? p.sections : [];
  const rec = p?.recommendation ?? {};
  return {
    restaurant: p?.restaurant ? str(p.restaurant) : null,
    cuisine: str(p?.cuisine),
    currency: str(p?.currency) || "$",
    sections: sections.map((s: any) => ({
      nameZh: str(s?.nameZh),
      nameEn: str(s?.nameEn),
      items: (Array.isArray(s?.items) ? s.items : []).map((i: any) => ({
        nameEn: str(i?.nameEn),
        nameZh: str(i?.nameZh),
        price: str(i?.price),
        descZh: str(i?.descZh),
        tags: Array.isArray(i?.tags) ? i.tags.map(str) : [],
        conflict: i?.conflict ? str(i.conflict) : null,
      })),
    })),
    recommendation: {
      summary: str(rec.summary),
      items: (Array.isArray(rec.items) ? rec.items : []).map((i: any) => ({
        nameEn: str(i?.nameEn),
        nameZh: str(i?.nameZh),
        price: str(i?.price),
        qty: Number(i?.qty) || 1,
        reason: str(i?.reason),
      })),
      estimatedTotal: str(rec.estimatedTotal),
      tips: str(rec.tips),
    },
    phrases: (Array.isArray(p?.phrases) ? p.phrases : []).map((x: any) => ({
      en: str(x?.en),
      zh: str(x?.zh),
    })),
  };
}

/** 把用户选的照片缩到长边 maxSide，转 JPEG dataURL（省流量、省 token） */
export function imageFileToDataUrl(file: File, maxSide = 1600, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error("无法处理图片"));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("这张图片打不开，请换一张"));
    };
    img.src = url;
  });
}

const PREFS_KEY = "lydia.menuPrefs";

export function loadPrefs(): MenuPrefs {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (raw) return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch {}
  return { ...DEFAULT_PREFS };
}

export function savePrefs(p: MenuPrefs) {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {}
}
