/**
 * AI 服务商预设（参考 CC Switch 的「选服务商 → 自动填 Base URL → 选模型」）。
 *
 * 只包含公开的 OpenAI 兼容端点，不包含任何密钥。
 * Web 与移动端共用同一份目录，避免两端下拉里的服务商名称 / 地址漂移。
 */

export interface AiModelPreset {
  id: string;
  label: string;
  /** 是否支持图片输入（AI 识图必需）。缺省视为支持。 */
  vision?: boolean;
  hint?: string;
}

export interface AiProviderPreset {
  id: string;
  name: string;
  shortName: string;
  /** OpenAI 兼容 Base URL；custom 为空字符串。 */
  baseUrl: string;
  keyHint: string;
  models: AiModelPreset[];
  note?: string;
}

export const CUSTOM_AI_PROVIDER_ID = "custom";

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    id: "openai",
    name: "OpenAI",
    shortName: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    keyHint: "sk-…",
    models: [
      { id: "gpt-4.1-mini", label: "GPT-4.1 mini", vision: true, hint: "速度快，识图够用" },
      { id: "gpt-4o-mini", label: "GPT-4o mini", vision: true },
      { id: "gpt-4.1", label: "GPT-4.1", vision: true, hint: "识别更准，成本更高" },
    ],
  },
  {
    id: "deepseek",
    name: "DeepSeek 深度求索",
    shortName: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    keyHint: "sk-…",
    models: [
      { id: "deepseek-chat", label: "DeepSeek Chat", vision: false, hint: "文本模型，不支持识图" },
      { id: "deepseek-reasoner", label: "DeepSeek Reasoner", vision: false, hint: "推理模型，不支持识图" },
    ],
    note: "DeepSeek 官方接口目前以文本为主；识图请选支持视觉的模型。",
  },
  {
    id: "qwen",
    name: "通义千问 · 阿里云百炼",
    shortName: "千问",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    keyHint: "sk-…",
    models: [
      { id: "qwen-vl-max", label: "Qwen-VL Max", vision: true, hint: "识图首选" },
      { id: "qwen-vl-plus", label: "Qwen-VL Plus", vision: true, hint: "更快更便宜" },
      { id: "qwen-plus", label: "Qwen Plus", vision: false, hint: "文本模型" },
    ],
  },
  {
    id: "zhipu",
    name: "智谱 GLM",
    shortName: "智谱",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    keyHint: "…",
    models: [
      { id: "glm-4.6v", label: "GLM-4.6V", vision: true, hint: "识图首选" },
      { id: "glm-4.5v", label: "GLM-4.5V", vision: true },
      { id: "glm-4-plus", label: "GLM-4 Plus", vision: false, hint: "文本模型" },
    ],
  },
  {
    id: "kimi",
    name: "Kimi · 月之暗面",
    shortName: "Kimi",
    baseUrl: "https://api.moonshot.cn/v1",
    keyHint: "sk-…",
    models: [
      { id: "moonshot-v1-8k-vision-preview", label: "Moonshot Vision 8K", vision: true, hint: "识图" },
      { id: "kimi-latest", label: "Kimi Latest", vision: true },
      { id: "kimi-k2-0905-preview", label: "Kimi K2", vision: false, hint: "文本模型" },
    ],
  },
  {
    id: "siliconflow",
    name: "硅基流动 SiliconFlow",
    shortName: "硅基",
    baseUrl: "https://api.siliconflow.cn/v1",
    keyHint: "sk-…",
    models: [
      { id: "Qwen/Qwen2.5-VL-72B-Instruct", label: "Qwen2.5-VL 72B", vision: true, hint: "识图" },
      { id: "deepseek-ai/DeepSeek-V3", label: "DeepSeek V3", vision: false, hint: "文本模型" },
    ],
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    shortName: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    keyHint: "sk-or-…",
    models: [
      { id: "openai/gpt-4o-mini", label: "GPT-4o mini", vision: true },
      { id: "google/gemini-2.0-flash-001", label: "Gemini 2.0 Flash", vision: true },
    ],
    note: "OpenRouter 需要在服务商侧单独开通对应模型。",
  },
  {
    id: CUSTOM_AI_PROVIDER_ID,
    name: "自定义 OpenAI 兼容接口",
    shortName: "自定义",
    baseUrl: "",
    keyHint: "sk-…",
    models: [],
    note: "自建网关 / 中转站：手动填写 Base URL 与模型名。",
  },
];

const BY_ID = new Map(AI_PROVIDER_PRESETS.map((provider) => [provider.id, provider]));

export function aiProviderById(id: string | null | undefined): AiProviderPreset | null {
  const key = String(id ?? "").trim().toLowerCase();
  if (!key) return null;
  return BY_ID.get(key) ?? null;
}

/** 通过 Base URL 反查服务商（忽略末尾斜杠与大小写）。 */
export function aiProviderByBaseUrl(baseUrl: string | null | undefined): AiProviderPreset | null {
  const normalized = String(baseUrl ?? "").trim().replace(/\/+$/, "").toLowerCase();
  if (!normalized) return null;
  return (
    AI_PROVIDER_PRESETS.find(
      (provider) => provider.baseUrl && provider.baseUrl.replace(/\/+$/, "").toLowerCase() === normalized,
    ) ?? null
  );
}

/** 服务商默认模型（第一个预设）。 */
export function defaultAiModelFor(providerId: string | null | undefined): string {
  return aiProviderById(providerId)?.models[0]?.id ?? "";
}

/** 该服务商的预设模型里是否包含指定模型（用于判断「自定义模型」开关初始状态）。 */
export function aiProviderHasModel(providerId: string | null | undefined, model: string): boolean {
  const provider = aiProviderById(providerId);
  if (!provider) return false;
  const target = model.trim();
  return provider.models.some((item) => item.id === target);
}

/** 当前模型是否支持识图；未知模型返回 null（不阻断，只提示）。 */
export function aiModelVisionSupport(providerId: string | null | undefined, model: string): boolean | null {
  const provider = aiProviderById(providerId);
  if (!provider || provider.models.length === 0) return null;
  const found = provider.models.find((item) => item.id === model.trim());
  if (!found) return null;
  return found.vision !== false;
}
