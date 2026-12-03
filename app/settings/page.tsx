"use client";
// 设置：API 密钥 / 模型 / 数据备份与恢复 / 知识库向量

import { useEffect, useRef, useState } from "react";
import {
  SETTING_DEFAULTS,
  getRawSetting,
  setSetting,
  type SettingKey,
} from "@/lib/settings";
import { exportDump, flush, importDump, type DataDump } from "@/lib/local-db/engine";
import { prisma } from "@/lib/db";
import { useDbQuery } from "@/lib/use-db-query";

type FieldSpec = { key: SettingKey; label: string; hint?: string; secret?: boolean };

const KEY_FIELDS: FieldSpec[] = [
  { key: "OPENAI_API_KEY", label: "OpenAI API Key", hint: "问答、评估、职业匹配、评分都要用（sk-…）", secret: true },
  { key: "DEEPSEEK_API_KEY", label: "DeepSeek API Key", hint: "小红书引擎写稿主力；不填则全部用 OpenAI", secret: true },
];

const MODEL_FIELDS: FieldSpec[] = [
  { key: "OPENAI_CHAT_MODEL", label: "OpenAI 对话模型" },
  { key: "OPENAI_SEARCH_MODEL", label: "联网搜索模型", hint: "抓政策 / 热点用" },
  { key: "OPENAI_VISION_MODEL", label: "看图模型", hint: "菜单翻译识图用" },
  { key: "OPENAI_EMBEDDING_MODEL", label: "向量模型", hint: "改了要重新生成全部向量" },
  { key: "DEEPSEEK_MODEL", label: "DeepSeek 模型" },
  { key: "OPENAI_BASE_URL", label: "OpenAI 代理地址（可选）", hint: "一般留空" },
  { key: "ENGINE_MAX_CONCURRENCY", label: "引擎并发数", hint: "遇到 429 限流可调小" },
];

export default function SettingsPage() {
  const [values, setValues] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showModels, setShowModels] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const v: Record<string, string> = {};
    for (const f of [...KEY_FIELDS, ...MODEL_FIELDS]) v[f.key] = getRawSetting(f.key);
    setValues(v);
  }, []);

  const stats = useDbQuery(async () => {
    const [entries, embedded, sessions, assessments, runs] = await Promise.all([
      prisma.knowledgeEntry.count(),
      prisma.knowledgeEntry.count({ where: { embedding: { not: null } } }),
      prisma.chatSession.count(),
      prisma.assessment.count(),
      prisma.engineRun.count(),
    ]);
    return { entries, embedded, sessions, assessments, runs };
  });

  function save() {
    for (const [k, v] of Object.entries(values)) setSetting(k as SettingKey, v);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  async function testKey() {
    save();
    setBusy("test");
    setMsg(null);
    try {
      const { getProvider } = await import("@/lib/ai/provider");
      const p = await getProvider();
      const r = await p.chat([{ role: "user", content: "回复两个字：你好" }], { maxTokens: 2000 });
      let text = `OpenAI 可用 ✓（${p.chatModel}：${r.content.slice(0, 20)}）`;
      if (values.DEEPSEEK_API_KEY) {
        const base = (values.DEEPSEEK_BASE_URL || "https://api.deepseek.com").replace(/\/$/, "");
        const { aiFetch } = await import("@/lib/ai/native-fetch");
        const res = await aiFetch(base + "/chat/completions", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${values.DEEPSEEK_API_KEY.trim()}` },
          body: JSON.stringify({
            model: values.DEEPSEEK_MODEL || "deepseek-chat",
            messages: [{ role: "user", content: "回复两个字：你好" }],
            max_tokens: 20,
          }),
        });
        if (!res.ok) throw new Error(`DeepSeek ${res.status}：${(await res.text()).slice(0, 120)}`);
        text += "；DeepSeek 可用 ✓";
      }
      setMsg({ ok: true, text });
    } catch (e: any) {
      setMsg({ ok: false, text: "测试失败：" + (e?.message ?? String(e)) });
    } finally {
      setBusy(null);
    }
  }

  async function embedMissing(all = false) {
    setBusy("embed");
    setMsg(null);
    try {
      const { getProvider } = await import("@/lib/ai/provider");
      const { buildEmbeddingText } = await import("@/lib/ai/embeddings");
      const { serializeEmbedding } = await import("@/lib/ai/similarity");
      const provider = await getProvider();
      const entries = await prisma.knowledgeEntry.findMany({
        where: all ? {} : { embedding: null },
        include: { tags: true },
      });
      for (let i = 0; i < entries.length; i += 50) {
        const chunk = entries.slice(i, i + 50);
        const vectors = await provider.embedBatch(
          chunk.map((e) =>
            buildEmbeddingText({
              title: e.title,
              category: e.category,
              tags: e.tags.map((t) => t.name),
              contentMd: e.contentMd,
            })
          )
        );
        for (let j = 0; j < chunk.length; j++) {
          await prisma.knowledgeEntry.update({
            where: { id: chunk[j].id },
            data: {
              embedding: serializeEmbedding(vectors[j]),
              embeddingModel: provider.embeddingModel,
              embeddingUpdatedAt: new Date(),
            },
          });
        }
      }
      setMsg({ ok: true, text: `已为 ${entries.length} 条知识生成向量` });
    } catch (e: any) {
      setMsg({ ok: false, text: "生成失败：" + (e?.message ?? String(e)) });
    } finally {
      setBusy(null);
    }
  }

  async function doExport() {
    setBusy("export");
    setMsg(null);
    try {
      await flush();
      const json = JSON.stringify(exportDump());
      const stamp = new Date().toISOString().slice(0, 10);
      const filename = `lydia-backup-${stamp}.json`;
      const { Capacitor } = await import("@capacitor/core");
      if (Capacitor.isNativePlatform()) {
        const { Filesystem, Directory, Encoding } = await import("@capacitor/filesystem");
        const { Share } = await import("@capacitor/share");
        const res = await Filesystem.writeFile({
          path: filename,
          data: json,
          directory: Directory.Cache,
          encoding: Encoding.UTF8,
        });
        await Share.share({ title: "Lydia's Study 备份", url: res.uri, dialogTitle: "保存备份到…" });
      } else {
        const blob = new Blob([json], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        a.click();
        URL.revokeObjectURL(a.href);
      }
      setMsg({ ok: true, text: `备份已生成（${(json.length / 1024 / 1024).toFixed(1)} MB），请保存到网盘/微信文件传输助手` });
    } catch (e: any) {
      if (String(e?.message).includes("cancel")) setMsg(null);
      else setMsg({ ok: false, text: "导出失败：" + (e?.message ?? String(e)) });
    } finally {
      setBusy(null);
    }
  }

  async function doImport(file: File, mode: "merge" | "replace") {
    setBusy("import");
    setMsg(null);
    try {
      const dump = JSON.parse(await file.text()) as DataDump;
      if (!dump?.tables) throw new Error("不是有效的备份文件");
      importDump(dump, mode);
      await flush();
      const n = Object.entries(dump.tables)
        .filter(([k]) => !k.startsWith("_"))
        .reduce((s, [, rows]) => s + rows.length, 0);
      setMsg({ ok: true, text: `导入成功：共 ${n} 条记录（${mode === "merge" ? "合并" : "覆盖"}）` });
    } catch (e: any) {
      setMsg({ ok: false, text: "导入失败：" + (e?.message ?? String(e)) });
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const [importMode, setImportMode] = useState<"merge" | "replace">("merge");
  const s = stats.data;

  return (
    <div className="space-y-8 max-w-2xl">
      <div>
        <h1 className="font-serif text-3xl text-ink-900">设置</h1>
        <p className="text-sm text-ink-500 mt-1">所有数据和密钥只保存在这台手机里</p>
      </div>

      {msg && (
        <div
          className={`rounded-2xl px-4 py-3 text-sm break-all ${
            msg.ok ? "bg-emerald-50 text-emerald-700 border border-emerald-100" : "bg-rose-50 text-rose-700 border border-rose-100"
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* API 密钥 */}
      <section className="bg-white rounded-3xl shadow-soft p-5 md:p-6 space-y-4">
        <h2 className="font-serif text-xl text-ink-900">🔑 AI 密钥</h2>
        {KEY_FIELDS.map((f) => (
          <Field key={f.key} spec={f} value={values[f.key] ?? ""} onChange={(v) => setValues({ ...values, [f.key]: v })} />
        ))}

        <button type="button" onClick={() => setShowModels(!showModels)} className="text-sm text-brand-600">
          {showModels ? "收起高级设置 ▲" : "高级设置（模型名称等）▼"}
        </button>
        {showModels &&
          MODEL_FIELDS.map((f) => (
            <Field key={f.key} spec={f} value={values[f.key] ?? ""} onChange={(v) => setValues({ ...values, [f.key]: v })} />
          ))}

        <div className="flex gap-3 flex-wrap pt-2">
          <button onClick={save} className="px-6 py-2.5 rounded-full bg-gradient-rose-button text-white text-sm font-medium shadow-soft">
            {saved ? "已保存 ✓" : "保存"}
          </button>
          <button
            onClick={testKey}
            disabled={busy !== null}
            className="px-6 py-2.5 rounded-full border border-brand-200 text-brand-700 text-sm disabled:opacity-50"
          >
            {busy === "test" ? "测试中…" : "保存并测试"}
          </button>
        </div>
      </section>

      {/* 知识库向量 */}
      <section className="bg-white rounded-3xl shadow-soft p-5 md:p-6 space-y-3">
        <h2 className="font-serif text-xl text-ink-900">🧠 知识库向量</h2>
        <p className="text-sm text-ink-600">
          AI 问答靠向量检索知识库。已生成 <b>{s?.embedded ?? "…"}</b> / {s?.entries ?? "…"} 条。
          新增/编辑知识时会自动生成，失败的可以在这里补。
        </p>
        <div className="flex gap-3 flex-wrap">
          <button
            onClick={() => embedMissing(false)}
            disabled={busy !== null}
            className="px-5 py-2.5 rounded-full border border-brand-200 text-brand-700 text-sm disabled:opacity-50"
          >
            {busy === "embed" ? "生成中…" : "补齐缺失的向量"}
          </button>
          <button
            onClick={() => confirm("确定全部重新生成？会消耗少量 OpenAI 额度") && embedMissing(true)}
            disabled={busy !== null}
            className="px-5 py-2.5 rounded-full border border-cream-300 text-ink-500 text-sm disabled:opacity-50"
          >
            全部重新生成
          </button>
        </div>
      </section>

      {/* 备份 */}
      <section className="bg-white rounded-3xl shadow-soft p-5 md:p-6 space-y-4">
        <h2 className="font-serif text-xl text-ink-900">💾 备份与恢复</h2>
        <p className="text-sm text-ink-600">
          当前：{s ? `${s.entries} 条知识 · ${s.sessions} 个对话 · ${s.assessments} 份评估 · ${s.runs} 次引擎运行` : "…"}
          <br />
          <span className="text-ink-400">卸载 App 或换手机前，记得先导出备份。</span>
        </p>
        <button
          onClick={doExport}
          disabled={busy !== null}
          className="px-6 py-2.5 rounded-full bg-gradient-rose-button text-white text-sm font-medium shadow-soft disabled:opacity-50"
        >
          {busy === "export" ? "导出中…" : "导出备份"}
        </button>

        <div className="border-t border-cream-200 pt-4 space-y-3">
          <p className="text-sm text-ink-700">导入备份</p>
          <div className="flex gap-4 text-sm text-ink-600">
            <label className="flex items-center gap-1.5">
              <input type="radio" checked={importMode === "merge"} onChange={() => setImportMode("merge")} />
              合并（保留手机里已有的）
            </label>
            <label className="flex items-center gap-1.5">
              <input type="radio" checked={importMode === "replace"} onChange={() => setImportMode("replace")} />
              覆盖
            </label>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            disabled={busy !== null}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (importMode === "replace" && !confirm("覆盖会清空手机里同类数据，确定吗？")) {
                e.target.value = "";
                return;
              }
              doImport(f, importMode);
            }}
            className="block text-sm text-ink-600 file:mr-3 file:px-4 file:py-2 file:rounded-full file:border-0 file:bg-brand-50 file:text-brand-700"
          />
        </div>
      </section>

      <p className="text-center text-xs text-ink-400">Lydia&apos;s Study · 手机版 v2.0</p>
    </div>
  );
}

function Field({ spec, value, onChange }: { spec: FieldSpec; value: string; onChange: (v: string) => void }) {
  const [show, setShow] = useState(false);
  const placeholder = SETTING_DEFAULTS[spec.key] ? `默认 ${SETTING_DEFAULTS[spec.key]}` : spec.secret ? "未填写" : "";
  return (
    <label className="block">
      <span className="text-sm text-ink-700">{spec.label}</span>
      <div className="mt-1 flex gap-2">
        <input
          type={spec.secret && !show ? "password" : "text"}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          className="flex-1 min-w-0 rounded-xl border border-cream-300 bg-cream-50 px-3 py-2.5 text-sm text-ink-800 focus:outline-none focus:border-brand-300"
        />
        {spec.secret && (
          <button type="button" onClick={() => setShow(!show)} className="px-3 text-xs text-ink-500">
            {show ? "隐藏" : "显示"}
          </button>
        )}
      </div>
      {spec.hint && <span className="text-xs text-ink-400">{spec.hint}</span>}
    </label>
  );
}
