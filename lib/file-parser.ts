// PDF / DOCX / TXT 文本提取（手机版：在 App 内直接解析，不经过服务器）

export async function extractText(file: File): Promise<string> {
  const ext = file.name.toLowerCase().split(".").pop();
  switch (ext) {
    case "pdf":
      return extractPdf(await file.arrayBuffer());
    case "docx":
      return extractDocx(await file.arrayBuffer());
    case "txt":
    case "md":
      return await file.text();
    default:
      throw new Error(`不支持的文件格式: .${ext}（支持 .pdf / .docx / .txt / .md）`);
  }
}

async function extractPdf(data: ArrayBuffer): Promise<string> {
  try {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.js";
    const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
    const pages: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      let line = "";
      const lines: string[] = [];
      for (const item of content.items as any[]) {
        if (typeof item.str !== "string") continue;
        line += item.str;
        if (item.hasEOL) {
          lines.push(line);
          line = "";
        }
      }
      if (line) lines.push(line);
      pages.push(lines.join("\n"));
    }
    return pages.join("\n\n");
  } catch (e: any) {
    throw new Error(`PDF 解析失败: ${e?.message}`);
  }
}

async function extractDocx(data: ArrayBuffer): Promise<string> {
  try {
    const mammoth: any = await import("mammoth");
    const result = await (mammoth.default ?? mammoth).extractRawText({ arrayBuffer: data });
    return result.value;
  } catch (e: any) {
    throw new Error(`DOCX 解析失败: ${e?.message}`);
  }
}
