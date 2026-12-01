import { describe, expect, it } from "vitest";
import {
  DEFAULT_AI_BASE_URL,
  DEFAULT_AI_MODEL,
  clearAiKey,
  loadAiConfig,
  loadAiStatus,
  normalizeAiBaseUrl,
  saveAiConfig,
} from "./local-ai-config";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    dump: () => Object.fromEntries(map),
  };
}

describe("web local AI config", () => {
  it("stores and loads config only through the provided browser storage", () => {
    const storage = memoryStorage();
    saveAiConfig({ baseUrl: "https://example.com/v1/", model: "vision-test", apiKey: " sk-local " }, "alice", storage);
    expect(loadAiStatus("alice", storage)).toEqual({
      hasKey: true,
      baseUrl: "https://example.com/v1",
      model: "vision-test",
    });
    expect(loadAiConfig("alice", storage)).toMatchObject({ apiKey: "sk-local", baseUrl: "https://example.com/v1" });
  });

  it("does not leak a key across browser-local account scopes", () => {
    const storage = memoryStorage();
    saveAiConfig({ baseUrl: DEFAULT_AI_BASE_URL, model: DEFAULT_AI_MODEL, apiKey: "sk-alice" }, "alice", storage);
    expect(loadAiStatus("alice", storage).hasKey).toBe(true);
    expect(loadAiStatus("bob", storage).hasKey).toBe(false);
    expect(loadAiConfig("bob", storage)).toBeNull();
  });

  it("keeps the existing key when the edit field is left blank", () => {
    const storage = memoryStorage();
    saveAiConfig({ baseUrl: DEFAULT_AI_BASE_URL, model: DEFAULT_AI_MODEL, apiKey: "sk-first" }, "alice", storage);
    saveAiConfig({ baseUrl: "https://relay.example/v1", model: "m2", apiKey: "" }, "alice", storage);
    expect(loadAiConfig("alice", storage)).toMatchObject({ apiKey: "sk-first", baseUrl: "https://relay.example/v1", model: "m2" });
  });

  it("deletes only the key and keeps non-sensitive endpoint settings", () => {
    const storage = memoryStorage();
    saveAiConfig({ baseUrl: "https://relay.example/v1", model: "m2", apiKey: "sk-first" }, "alice", storage);
    clearAiKey("alice", storage);
    expect(loadAiStatus("alice", storage)).toMatchObject({ hasKey: false, baseUrl: "https://relay.example/v1", model: "m2" });
    expect(JSON.stringify(storage.dump())).not.toContain("sk-first");
  });

  it("rejects non-http endpoints", () => {
    expect(() => normalizeAiBaseUrl("javascript:alert(1)")).toThrow("只支持 http / https");
    expect(() => normalizeAiBaseUrl("not-a-url")).toThrow("格式不正确");
  });

  it("requires an API key on first save", () => {
    const storage = memoryStorage();
    expect(() => saveAiConfig({ baseUrl: DEFAULT_AI_BASE_URL, model: DEFAULT_AI_MODEL }, "alice", storage)).toThrow("请填写 API Key");
  });
});
