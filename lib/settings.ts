// 手机版设置：API 密钥、模型名等保存在手机本地（localStorage），替代服务器上的 .env
// 密钥只存在这台手机里，不会打包进 APK。

export const SETTING_KEYS = [
  "OPENAI_API_KEY",
  "OPENAI_BASE_URL",
  "OPENAI_CHAT_MODEL",
  "OPENAI_EMBEDDING_MODEL",
  "OPENAI_SEARCH_MODEL",
  "OPENAI_VISION_MODEL",
  "DEEPSEEK_API_KEY",
  "DEEPSEEK_BASE_URL",
  "DEEPSEEK_MODEL",
  "ENGINE_MAX_CONCURRENCY",
] as const;

export type SettingKey = (typeof SETTING_KEYS)[number];

export const SETTING_DEFAULTS: Partial<Record<SettingKey, string>> = {
  OPENAI_CHAT_MODEL: "gpt-5-nano",
  OPENAI_EMBEDDING_MODEL: "text-embedding-3-small",
  OPENAI_SEARCH_MODEL: "gpt-4o-mini-search-preview",
  OPENAI_VISION_MODEL: "gpt-4o-mini",
  DEEPSEEK_MODEL: "deepseek-chat",
  ENGINE_MAX_CONCURRENCY: "4",
};

const PREFIX = "lydia.setting.";

function storage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** 读取设置；没填则返回默认值；都没有返回 undefined（与 process.env 行为一致） */
export function env(name: SettingKey): string | undefined {
  const v = storage()?.getItem(PREFIX + name);
  if (v && v.trim()) return v.trim();
  return SETTING_DEFAULTS[name];
}

/** 只读用户填写的值（不含默认值），给设置页用 */
export function getRawSetting(name: SettingKey): string {
  return storage()?.getItem(PREFIX + name) ?? "";
}

export function setSetting(name: SettingKey, value: string) {
  const s = storage();
  if (!s) return;
  if (value.trim()) s.setItem(PREFIX + name, value.trim());
  else s.removeItem(PREFIX + name);
}

export function hasOpenAIKey(): boolean {
  return !!env("OPENAI_API_KEY");
}

export function hasDeepSeekKey(): boolean {
  return !!env("DEEPSEEK_API_KEY");
}
