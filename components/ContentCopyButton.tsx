"use client";

import { useState } from "react";
import { copyText } from "@/lib/clipboard";

export function ContentCopyButton({
  text,
  label = "📋 复制全文",
}: {
  text: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (await copyText(text)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <button type="button" onClick={handleCopy} className="btn-primary text-sm">
      {copied ? "✓ 已复制" : label}
    </button>
  );
}
