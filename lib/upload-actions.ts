// 文件导入 / AI 标签推荐 / 导入建条目（原 app/api/* 路由，手机版改为 App 内直接调用）

import { prisma } from "@/lib/db";
import { extractText } from "@/lib/file-parser";
import { suggestTagsAndCategory } from "@/lib/ai/auto-tagger";
import { tryEmbedEntry } from "@/lib/ai/embeddings";

const MAX_SIZE = 10 * 1024 * 1024;

export type UploadResult = {
  filename: string;
  textLength: number;
  extractedText: string;
  suggestedTitle: string;
  suggestedCategory?: string | null;
  suggestedTags?: string[];
};

/** 解析文件并让 AI 推荐标题/分类/标签。失败时抛出带中文说明的 Error */
export async function processUpload(file: File): Promise<UploadResult> {
  if (file.size > MAX_SIZE) throw new Error("文件过大（最大 10MB）");
  const text = await extractText(file);
  if (!text || text.trim().length < 20) throw new Error("文件内容太少或无法提取文本");
  const suggestion = await suggestTagsAndCategory("", text);
  return {
    filename: file.name,
    textLength: text.length,
    extractedText: text,
    suggestedTitle: suggestion.title ?? file.name.replace(/\.[^.]+$/, ""),
    suggestedCategory: suggestion.category,
    suggestedTags: suggestion.tags,
  };
}

/** AI 推荐标签和分类 */
export async function suggestTags(title: string, content: string) {
  if (!content || content.trim().length < 10) throw new Error("请先输入正文（至少 10 个字）");
  return suggestTagsAndCategory(title?.trim() ?? "", content.trim());
}

/** 从导入结果创建知识条目，返回新条目 id */
export async function createEntryFromImport(input: {
  title: string;
  contentMd: string;
  category?: string | null;
  visibility?: string;
  tags?: string;
}): Promise<{ id: string; title: string }> {
  const title = input.title.trim();
  const contentMd = input.contentMd.trim();
  if (!title || !contentMd) throw new Error("标题和正文不能为空");
  const tagNames = (input.tags ?? "")
    .split(/[,，\s]+/)
    .map((t) => t.replace(/^#/, "").trim())
    .filter((t) => t.length > 0);
  const tags = await Promise.all(
    tagNames.map((name) => prisma.tag.upsert({ where: { name }, create: { name }, update: {} }))
  );
  const entry = await prisma.knowledgeEntry.create({
    data: {
      title,
      contentMd,
      category: input.category?.trim() || null,
      visibility: input.visibility ?? "PRIVATE",
      tags: { connect: tags.map((t) => ({ id: t.id })) },
    },
  });
  void tryEmbedEntry(entry.id);
  return { id: entry.id, title: entry.title };
}
