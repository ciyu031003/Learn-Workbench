import * as SecureStore from "expo-secure-store";

/**
 * AI 服务配置 · 只存在本机安全存储。
 *
 * 纪律（隐私）：
 * - API Key 只写入 expo-secure-store（iOS Keychain / Android Keystore），
 *   绝不进入 Zustand persist、AsyncStorage、同步队列、日志或项目自建后端；
 * - Base URL / 模型名同样放在 SecureStore，避免被 web 端同步覆盖；
 * - 图片只在用户主动识别时，从设备直接发往用户填写的第三方 AI 服务。
 */

const KEY_API = "lw.ai.apiKey";
const KEY_BASE = "lw.ai.baseUrl";
const KEY_MODEL = "lw.ai.model";

export const DEFAULT_AI_BASE_URL = "https://api.openai.com/v1";
export const DEFAULT_AI_MODEL = "gpt-4.1-mini";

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

async function safeGet(key: string): Promise<string> {
  try {
    return (await SecureStore.getItemAsync(key)) ?? "";
  } catch {
    return "";
  }
}

export async function loadAiStatus(): Promise<AiStatus> {
  const [apiKey, baseUrl, model] = await Promise.all([safeGet(KEY_API), safeGet(KEY_BASE), safeGet(KEY_MODEL)]);
  return {
    hasKey: apiKey.length > 0,
    baseUrl: baseUrl || DEFAULT_AI_BASE_URL,
    model: model || DEFAULT_AI_MODEL,
  };
}

export async function loadAiConfig(): Promise<AiConfig | null> {
  const status = await loadAiStatus();
  if (!status.hasKey) return null;
  return { apiKey: await safeGet(KEY_API), baseUrl: status.baseUrl, model: status.model };
}

export async function saveAiConfig(input: { baseUrl: string; model: string; apiKey?: string }): Promise<void> {
  const baseUrl = input.baseUrl.trim() || DEFAULT_AI_BASE_URL;
  const model = input.model.trim() || DEFAULT_AI_MODEL;
  await SecureStore.setItemAsync(KEY_BASE, baseUrl);
  await SecureStore.setItemAsync(KEY_MODEL, model);
  if (input.apiKey !== undefined && input.apiKey.trim().length > 0) {
    await SecureStore.setItemAsync(KEY_API, input.apiKey.trim());
  }
}

export async function clearAiKey(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY_API).catch(() => {});
}

export type AiScanKind = "sleep" | "meal";

const PROMPTS: Record<AiScanKind, string> = {
  sleep:
    "你是睡眠数据录入助手。请读取图片（健康 App 截图 / 手环截图 / 纸质睡眠记录），提取这一晚的睡眠数据。只输出一个 JSON 对象，不要输出解释：\n" +
    '{"date":"YYYY-MM-DD 或空字符串","durationMin":数字或null,"bedtime":"HH:MM 或空字符串","wakeTime":"HH:MM 或空字符串","deepMin":数字或null,"remMin":数字或null,"awakeCount":数字或null,"efficiencyPct":数字或null,"confidence":0到1}\n' +
    "要求：看不清或图片里没有的字段一律用 null，不要猜测；durationMin 是最重要的字段，单位分钟；deepMin/remMin 也换算成分钟。",
  meal:
    "你是饮食营养录入助手。请读取图片中的食物（餐盘 / 包装 / 菜单），估算这一份食物的营养。只输出一个 JSON 对象，不要输出解释：\n" +
    '{"name":"食物名称","portion":"份量描述","unit":"份","kcal":数字,"proteinG":数字,"carbsG":数字,"fatG":数字,"meal":"breakfast|lunch|dinner|snack","confidence":0到1}\n' +
    "要求：热量与三大营养素按整份估算；不确定时给出保守估计，confidence 写低一些。",
};

function chatEndpoint(baseUrl: string): string {
  const base = baseUrl.trim().replace(/\/+$/, "");
  return /\/chat\/completions$/i.test(base) ? base : base + "/chat/completions";
}

function extractJsonObject(text: string): Record<string, unknown> {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const source = fenced ? fenced[1] : text;
  const start = source.indexOf("{");
  const end = source.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("AI 没有返回可解析的数据");
  return JSON.parse(source.slice(start, end + 1)) as Record<string, unknown>;
}

/** 直接调用用户配置的 OpenAI 兼容服务；不经过学习工作台后端 */
export async function analyzeImage(input: {
  kind: AiScanKind;
  base64: string;
  mimeType: string;
}): Promise<Record<string, unknown>> {
  const config = await loadAiConfig();
  if (!config) throw new Error("请先在设置中配置 AI 服务密钥");

  const payload: Record<string, unknown> = {
    model: config.model,
    temperature: 0.1,
    messages: [
      { role: "system", content: "你只输出合法 JSON，不要 Markdown，不要额外解释。" },
      {
        role: "user",
        content: [
          { type: "text", text: PROMPTS[input.kind] },
          {
            type: "image_url",
            image_url: { url: `data:${input.mimeType};base64,${input.base64}` },
          },
        ],
      },
    ],
  };

  const send = async (withJsonFormat: boolean) => {
    const body = withJsonFormat ? { ...payload, response_format: { type: "json_object" } } : payload;
    return fetch(chatEndpoint(config.baseUrl), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + config.apiKey,
      },
      body: JSON.stringify(body),
    });
  };

  let response = await send(true);
  if (!response.ok && response.status === 400) {
    // 部分兼容服务不支持 response_format，去掉重试一次
    response = await send(false);
  }
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new Error("AI 密钥无效或没有权限");
    if (response.status === 429) throw new Error("AI 服务请求过于频繁，请稍后再试");
    const text = await response.text().catch(() => "");
    throw new Error("AI 识别失败（" + response.status + "）" + (text ? "，请检查模型是否支持图片" : ""));
  }

  const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  const content = data.choices?.[0]?.message?.content ?? "";
  return extractJsonObject(content);
}
