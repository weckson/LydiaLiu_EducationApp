// AI 接口请求走安卓原生网络（CapacitorHttp），绕开 WebView 的跨域(CORS)限制。
// OpenAI 的报错响应不带 CORS 头，在 WebView 里直接 fetch 会被拦成 "Connection error"。
// 非安卓环境（电脑浏览器调试）退回普通 fetch。

import { Capacitor, CapacitorHttp } from "@capacitor/core";

function headersToObject(h: HeadersInit | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!h) return out;
  if (h instanceof Headers) h.forEach((v, k) => (out[k] = v));
  else if (Array.isArray(h)) for (const [k, v] of h) out[k] = v;
  else Object.assign(out, h);
  return out;
}

export async function aiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  if (!Capacitor.isNativePlatform()) return fetch(input, init);

  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  // 原生层会重新序列化 JSON，长度可能与 SDK 算的不同 → 去掉 content-length 让系统自己算
  const headers = Object.fromEntries(
    Object.entries(headersToObject(init.headers)).filter(([k]) => k.toLowerCase() !== "content-length")
  );
  let data: unknown = undefined;
  if (typeof init.body === "string") {
    const ct = Object.entries(headers).find(([k]) => k.toLowerCase() === "content-type")?.[1] ?? "";
    data = ct.includes("json") ? JSON.parse(init.body) : init.body;
  } else if (init.body != null) {
    throw new Error("aiFetch 只支持字符串请求体");
  }

  const res = await CapacitorHttp.request({
    url,
    method: (init.method || "GET").toUpperCase(),
    headers,
    data,
    responseType: "text",
    connectTimeout: 30_000,
    readTimeout: 300_000,
  });

  const body = typeof res.data === "string" ? res.data : JSON.stringify(res.data ?? "");
  const nullBody = res.status === 204 || res.status === 304;
  return new Response(nullBody ? null : body, {
    status: res.status,
    headers: Object.fromEntries(
      Object.entries(res.headers || {}).filter(([k]) => !/^content-(encoding|length)$/i.test(k))
    ),
  });
}
