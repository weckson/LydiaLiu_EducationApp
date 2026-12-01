// 内容引擎 - 配图导演
//
// 对排名 Top 3 的候选稿生成完整的小红书封面+内页配图方案。
// 不生成图片本身，而是给出精准到可以直接执行的"拍摄/制作指令"——
// Lydia 拿着方案用 Canva / 醒图 / 手机实拍 15 分钟就能做出来。

import { engineChat, extractJson } from "./providers";
import type { ScoredCandidate } from "./scoring";

export type ImageBrief = {
  coverType: string; // 大字报 / 实拍+贴纸 / 截图标注 / 对比图 / 表格清单
  coverRatio: string; // 3:4 (小红书主流)
  overlayTitle: string; // 封面大字（比标题更短更炸）
  overlaySubtitle?: string; // 封面小字
  palette: string; // 配色方案
  fontHint: string; // 字体感觉
  layout: string; // 排版描述
  innerShots: string[]; // 内页图清单（2-5 张）
  toolHint: string; // 用什么工具做
  notes: string; // 注意事项
};

const DIRECTOR_SYSTEM = `你是小红书爆款封面设计指导，专做留学移民垂类。

你深知这个垂类的封面规律：
- **大字报封面**点击率最高：纯色/渐变底 + 超大粗体字 + 1-2 个贴纸 emoji
- 字越少越好：封面大字 ≤ 12 个字，痛点/数字前置
- 高饱和底色（姜黄/砖红/克莱因蓝）或奶油低饱和，避免纯白
- 信息截图类封面要加红框/箭头标注
- 对比类封面用左右分屏（绿勾 vs 红叉）
- 实拍类要有"人在场景里"的真实感（图书馆/机场/办公室）

为给定的帖子输出一套可直接执行的配图方案。输出严格 JSON：
{
  "coverType": "大字报",
  "coverRatio": "3:4",
  "overlayTitle": "学签暴涨25%",
  "overlaySubtitle": "7月1日生效 · 附自救清单",
  "palette": "砖红底 #C0392B + 奶白大字 + 黄色高亮关键词",
  "fontHint": "超粗黑体（思源黑体 Heavy），数字用艺术字放大",
  "layout": "标题占上 2/3 居中，副标题下方小字，右下角放一个 😱 贴纸",
  "innerShots": [
    "图2：官网截图，红框圈出新费用，加箭头和『涨了!』贴纸",
    "图3：新旧费用对比表格（用 Canva 表格模板，绿色旧价划掉）",
    "图4：应对清单 checklist 风格，3-5 条",
    "图5：个人微信二维码引导图（『拿不准来问』）"
  ],
  "toolHint": "Canva 搜『小红书封面 大字报』模板改字 10 分钟搞定",
  "notes": "封面字不要超过12个；价格数字一定要比其他字大一倍"
}`;

export async function generateImageBriefs(
  topCandidates: ScoredCandidate[],
  topic: string
): Promise<Map<string, ImageBrief>> {
  const briefs = new Map<string, ImageBrief>();

  await Promise.all(
    topCandidates.map(async (c) => {
      try {
        const result = await engineChat(
          "director",
          [
            { role: "system", content: DIRECTOR_SYSTEM },
            {
              role: "user",
              content: `主题：${topic}\n\n标题：${c.title}\n\n正文（前500字）：\n${c.content.slice(0, 500)}\n\n切入角度：${c.angle}\n\n请输出配图方案 JSON。`,
            },
          ],
          1500
        );
        const parsed = extractJson<any>(result.content);
        if (parsed) {
          briefs.set(c.personaKey + "|" + c.angle + "|" + c.title, {
            coverType: String(parsed.coverType ?? "大字报"),
            coverRatio: String(parsed.coverRatio ?? "3:4"),
            overlayTitle: String(parsed.overlayTitle ?? c.title.slice(0, 12)),
            overlaySubtitle: parsed.overlaySubtitle ? String(parsed.overlaySubtitle) : undefined,
            palette: String(parsed.palette ?? ""),
            fontHint: String(parsed.fontHint ?? ""),
            layout: String(parsed.layout ?? ""),
            innerShots: Array.isArray(parsed.innerShots)
              ? parsed.innerShots.map(String).slice(0, 6)
              : [],
            toolHint: String(parsed.toolHint ?? ""),
            notes: String(parsed.notes ?? ""),
          });
        }
      } catch (e: any) {
        console.error(`[engine] 配图方案失败:`, e?.message);
      }
    })
  );

  return briefs;
}
