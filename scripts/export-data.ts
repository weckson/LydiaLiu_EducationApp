// 把 Prisma 数据库（SQLite）导出成手机 App 能导入的 JSON
//
// 两个用途：
// 1) 生成 App 内置的种子数据（含知识库向量）：
//      npx tsx scripts/export-data.ts --embed --out public/seed/data.json
// 2) 把服务器上的真实数据搬到手机：在服务器 ~/app 里运行
//      npx tsx scripts/export-data.ts --out lydia-backup.json
//    然后把 lydia-backup.json 传到手机，在 App「设置 → 导入备份」里选择它
//
// --embed：为缺少向量的知识条目调用 OpenAI 生成 embedding（需要 OPENAI_API_KEY）
// --only-seed：只导出知识库/标签/零食/餐厅/菜/清单模板（给内置种子用）

import { PrismaClient, Prisma } from "@prisma/client";
import OpenAI from "openai";
import fs from "node:fs";
import path from "node:path";

const prisma = new PrismaClient();
const args = process.argv.slice(2);
const outPath = args.includes("--out") ? args[args.indexOf("--out") + 1] : "lydia-backup.json";
const doEmbed = args.includes("--embed");
const onlySeed = args.includes("--only-seed");

const SEED_MODELS = new Set(["KnowledgeEntry", "Tag", "SnackRanking", "Restaurant", "Dish", "ChecklistTemplate"]);

function lowerFirst(s: string) {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

function buildEmbeddingText(e: { title: string; category: string | null; tags: string[]; contentMd: string }) {
  const parts = [`标题：${e.title}`];
  if (e.category) parts.push(`分类：${e.category}`);
  if (e.tags.length) parts.push(`标签：${e.tags.join(", ")}`);
  parts.push(`标题：${e.title}`);
  parts.push(`正文：${e.contentMd}`);
  return parts.join("\n");
}

async function embedMissing() {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("--embed 需要 OPENAI_API_KEY");
  const model = process.env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small";
  const client = new OpenAI({ apiKey, baseURL: process.env.OPENAI_BASE_URL || undefined });
  const entries = await prisma.knowledgeEntry.findMany({ where: { embedding: null }, include: { tags: true } });
  console.log(`需要生成向量：${entries.length} 条`);
  for (let i = 0; i < entries.length; i += 50) {
    const chunk = entries.slice(i, i + 50);
    const res = await client.embeddings.create({
      model,
      input: chunk.map((e) =>
        buildEmbeddingText({ ...e, tags: e.tags.map((t) => t.name) }).slice(0, 8000)
      ),
    });
    for (let j = 0; j < chunk.length; j++) {
      await prisma.knowledgeEntry.update({
        where: { id: chunk[j].id },
        data: {
          embedding: JSON.stringify(res.data[j].embedding),
          embeddingModel: model,
          embeddingUpdatedAt: new Date(),
        },
      });
    }
    console.log(`  已完成 ${Math.min(i + 50, entries.length)}/${entries.length}`);
  }
}

async function main() {
  if (doEmbed) await embedMissing();

  const tables: Record<string, any[]> = {};
  for (const m of Prisma.dmmf.datamodel.models) {
    if (onlySeed && !SEED_MODELS.has(m.name)) continue;
    const rows = await (prisma as any)[lowerFirst(m.name)].findMany();
    tables[m.name] = rows;
    console.log(`${m.name}: ${rows.length}`);
  }

  // 多对多：知识条目 ↔ 标签（与 App 本地库的连接表格式一致：A=KnowledgeEntry, B=Tag）
  if (tables.KnowledgeEntry) {
    const withTags = await prisma.knowledgeEntry.findMany({ select: { id: true, tags: { select: { id: true } } } });
    tables._rel_EntryTags = withTags.flatMap((e) => e.tags.map((t) => ({ A: e.id, B: t.id })));
    console.log(`_rel_EntryTags: ${tables._rel_EntryTags.length}`);
  }

  const dump = { version: 1, exportedAt: new Date().toISOString(), tables };
  fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(dump));
  const mb = (fs.statSync(outPath).size / 1024 / 1024).toFixed(2);
  console.log(`\n✓ 已导出到 ${outPath}（${mb} MB）`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
