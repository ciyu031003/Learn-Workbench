/**
 * Web 端 AI 接入配置 · 只保存在当前浏览器。
 *
 * 纪律（隐私）：
 * - API Key / Base URL / 模型只写入 localStorage，不经过学习工作台后端；
 * - 不进入账号同步、数据库、日志或任何服务端请求；
 * - 换账号时按用户名分桶，避免同一浏览器下不同账号互相看到密钥；
 * - 浏览器 localStorage 不是加密存储，清除站点数据会一并删除。
 */

export const DEFAULT_AI_BASE_URL = "https://api.openai.com/v1";
export const DEFAULT_AI_MODEL = "gpt-4.1-mini";

const STORAGE_PREFIX = "lw.ai.config.v1";

export type AiConfig = {
  apiKey: string;
  baseUrl: string;
  model: string;
};

export type AiStatus = {
  hasKey: boolean;
  baseUrl: string;
  model: string;
};

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

type AiStatusListener = () => void;

/** localStorage 是浏览器外部存储；用订阅 + 稳定快照供 useSyncExternalStore 读取。 */
const listeners = new Set<AiStatusListener>();
let revision = 0;
const statusCache = new Map<string, AiStatus>();
let storageBound = false;

function notifyConfigChanged(): void {
  revision += 1;
  statusCache.clear();
  for (const listener of listeners) listener();
}

function bindStorageEvents(): void {
  if (storageBound || typeof window === "undefined") return;
  storageBound = true;
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key.startsWith(STORAGE_PREFIX + ":")) notifyConfigChanged();
  });
}

function browserStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function storageKey(scope: string | null | undefined): string {
  const raw = (scope ?? "anonymous").trim() || "anonymous";
  return STORAGE_PREFIX + ":" + encodeURIComponent(raw);
}

export function normalizeAiBaseUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return DEFAULT_AI_BASE_URL;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error("Base URL 格式不正确");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Base URL 只支持 http / https");
  }
  return trimmed.replace(/\/+$/, "");
}

function readStored(storage: StorageLike | null, scope: string | null | undefined): Partial<AiConfig> | null {
  if (!storage) return null;
  let raw: string | null = null;
  try {
    raw = storage.getItem(storageKey(scope));
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Partial<AiConfig>;
  } catch {
    return null;
  }
}

function readConfig(storage: StorageLike | null, scope: string | null | undefined): AiConfig | null {
  const parsed = readStored(storage, scope);
  if (!parsed) return null;
  const apiKey = typeof parsed.apiKey === "string" ? parsed.apiKey.trim() : "";
  if (!apiKey) return null;
  try {
    return {
      apiKey,
      baseUrl: normalizeAiBaseUrl(typeof parsed.baseUrl === "string" ? parsed.baseUrl : ""),
      model: (typeof parsed.model === "string" && parsed.model.trim()) || DEFAULT_AI_MODEL,
    };
  } catch {
    return null;
  }
}

export function loadAiStatus(scope?: string | null, storage: StorageLike | null = browserStorage()): AiStatus {
  const config = readConfig(storage, scope);
  if (config) return { hasKey: true, baseUrl: config.baseUrl, model: config.model };
  const stored = readStored(storage, scope);
  let baseUrl = DEFAULT_AI_BASE_URL;
  try {
    baseUrl = normalizeAiBaseUrl(typeof stored?.baseUrl === "string" ? stored.baseUrl : "");
  } catch {
    // 存储里的地址坏了就回落默认值，页面仍可重新填写
  }
  return {
    hasKey: false,
    baseUrl,
    model: (typeof stored?.model === "string" && stored.model.trim()) || DEFAULT_AI_MODEL,
  };
}

export function loadAiConfig(scope?: string | null, storage: StorageLike | null = browserStorage()): AiConfig | null {
  return readConfig(storage, scope);
}

export function saveAiConfig(
  input: { baseUrl: string; model: string; apiKey?: string },
  scope?: string | null,
  storage: StorageLike | null = browserStorage()
): void {
  if (!storage) throw new Error("当前浏览器不支持本地存储");
  const stored = readStored(storage, scope);
  const existingKey = typeof stored?.apiKey === "string" ? stored.apiKey.trim() : "";
  const nextKey = input.apiKey !== undefined ? input.apiKey.trim() : "";
  const apiKey = nextKey || existingKey;
  if (!apiKey) throw new Error("请填写 API Key");
  const config: AiConfig = {
    apiKey,
    baseUrl: normalizeAiBaseUrl(input.baseUrl),
    model: input.model.trim() || DEFAULT_AI_MODEL,
  };
  storage.setItem(storageKey(scope), JSON.stringify(config));
  notifyConfigChanged();
}

/** 只删除密钥，保留 Base URL / 模型；清除站点数据会删除整条记录。 */
export function clearAiKey(scope?: string | null, storage: StorageLike | null = browserStorage()): void {
  if (!storage) return;
  const existing = readStored(storage, scope);
  if (!existing) return;
  storage.setItem(storageKey(scope), JSON.stringify({ ...existing, apiKey: "" }));
  notifyConfigChanged();
}

export function subscribeAiConfig(listener: AiStatusListener): () => void {
  bindStorageEvents();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getAiStatusSnapshot(scope?: string | null): AiStatus {
  const cacheKey = revision + ":" + storageKey(scope);
  const cached = statusCache.get(cacheKey);
  if (cached) return cached;
  const status = loadAiStatus(scope);
  statusCache.set(cacheKey, status);
  return status;
}

const SERVER_AI_STATUS: AiStatus = Object.freeze({
  hasKey: false,
  baseUrl: DEFAULT_AI_BASE_URL,
  model: DEFAULT_AI_MODEL,
});

export function getAiStatusServerSnapshot(): AiStatus {
  return SERVER_AI_STATUS;
}
