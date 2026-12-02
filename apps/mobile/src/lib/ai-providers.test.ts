import { describe, expect, it } from "vitest";
import {
  AI_PROVIDER_PRESETS,
  CUSTOM_AI_PROVIDER_ID,
  aiModelVisionSupport,
  aiProviderByBaseUrl,
  aiProviderById,
  aiProviderHasModel,
  defaultAiModelFor,
} from "@learn-workbench/shared/ai-providers";

describe("AI 服务商预设（CC Switch 式接入）", () => {
  it("覆盖 OpenAI / DeepSeek / 千问 / 智谱 / Kimi 等主流服务商", () => {
    const ids = AI_PROVIDER_PRESETS.map((provider) => provider.id);
    for (const id of ["openai", "deepseek", "qwen", "zhipu", "kimi"]) {
      expect(ids).toContain(id);
    }
    expect(ids).toContain(CUSTOM_AI_PROVIDER_ID);
  });

  it("非自定义服务商都有唯一的 https Base URL，且不带末尾斜杠", () => {
    const urls = AI_PROVIDER_PRESETS.filter((provider) => provider.id !== CUSTOM_AI_PROVIDER_ID).map(
      (provider) => provider.baseUrl
    );
    expect(new Set(urls).size).toBe(urls.length);
    for (const url of urls) {
      expect(url.startsWith("https://")).toBe(true);
      expect(url.endsWith("/")).toBe(false);
    }
  });

  it("选择服务商后能自动拿到默认模型", () => {
    expect(defaultAiModelFor("deepseek")).toBe("deepseek-chat");
    expect(defaultAiModelFor("qwen")).toBe("qwen-vl-max");
    expect(defaultAiModelFor(CUSTOM_AI_PROVIDER_ID)).toBe("");
    expect(defaultAiModelFor("not-exists")).toBe("");
  });

  it("已有配置通过 Base URL 反查服务商（忽略末尾斜杠与大小写）", () => {
    expect(aiProviderByBaseUrl("https://api.deepseek.com/v1")?.id).toBe("deepseek");
    expect(aiProviderByBaseUrl(" HTTPS://API.DEEPSEEK.COM/V1/ ")?.id).toBe("deepseek");
    expect(aiProviderByBaseUrl("https://example.com/v1")).toBeNull();
    expect(aiProviderByBaseUrl("")).toBeNull();
  });

  it("模型识图能力：文本模型返回 false，视觉模型返回 true，未知模型不阻断", () => {
    expect(aiModelVisionSupport("deepseek", "deepseek-chat")).toBe(false);
    expect(aiModelVisionSupport("qwen", "qwen-vl-max")).toBe(true);
    expect(aiModelVisionSupport("qwen", "qwen-plus")).toBe(false);
    expect(aiModelVisionSupport("qwen", "some-unknown-model")).toBeNull();
    expect(aiModelVisionSupport(CUSTOM_AI_PROVIDER_ID, "anything")).toBeNull();
  });

  it("旧配置的模型不在预设里时，页面应进入自定义模型态", () => {
    expect(aiProviderHasModel("qwen", "qwen-vl-max")).toBe(true);
    expect(aiProviderHasModel("qwen", "my-private-model")).toBe(false);
    expect(aiProviderHasModel(CUSTOM_AI_PROVIDER_ID, "anything")).toBe(false);
    expect(aiProviderHasModel("not-exists", "anything")).toBe(false);
  });

  it("服务商 id 大小写不敏感", () => {
    expect(aiProviderById("DeepSeek")?.id).toBe("deepseek");
    expect(aiProviderById("  KIMI " )?.id).toBe("kimi");
    expect(aiProviderById("")).toBeNull();
  });
});
