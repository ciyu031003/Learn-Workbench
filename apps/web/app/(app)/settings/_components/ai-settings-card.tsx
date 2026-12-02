"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import { Eye, EyeOff, KeyRound, Save, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import {
  AI_PROVIDER_PRESETS,
  CUSTOM_AI_PROVIDER_ID,
  aiModelVisionSupport,
  aiProviderByBaseUrl,
  aiProviderById,
  aiProviderHasModel,
  defaultAiModelFor,
} from "@learn-workbench/shared/ai-providers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToastStore } from "@/store/toast-store";
import {
  DEFAULT_AI_BASE_URL,
  DEFAULT_AI_MODEL,
  clearAiKey,
  getAiStatusServerSnapshot,
  getAiStatusSnapshot,
  saveAiConfig,
  subscribeAiConfig,
  type AiStatus,
} from "@/lib/ai/local-ai-config";

const inputClass =
  "h-10 w-full rounded-xl border border-white/25 bg-white/12 px-3 text-sm text-foreground outline-none backdrop-blur-md placeholder:text-muted-foreground focus:border-primary/60";

/**
 * Web「API 接入」卡：用户可写入自己的 OpenAI 兼容服务。
 *
 * 密钥只写当前浏览器 localStorage，按登录账号分桶；不经过后端、不进入数据库、
 * 不参与云同步。浏览器本地存储不是加密存储，页面里必须如实说明。
 */
export function AiSettingsCard({ scope }: { scope?: string | null }) {
  // localStorage 是外部存储：用 useSyncExternalStore 订阅，避免 effect 内同步 setState。
  const status = useSyncExternalStore(
    subscribeAiConfig,
    () => getAiStatusSnapshot(scope),
    getAiStatusServerSnapshot
  );
  const formKey = `${scope ?? "anonymous"}:${status.hasKey ? "1" : "0"}:${status.baseUrl}:${status.model}`;
  return <AiSettingsForm key={formKey} scope={scope} status={status} />;
}

function AiSettingsForm({ scope, status }: { scope?: string | null; status: AiStatus }) {
  const pushToast = useToastStore((s) => s.push);
  const [baseUrl, setBaseUrl] = useState(status.baseUrl);
  const [model, setModel] = useState(status.model);
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [busy, setBusy] = useState(false);
  const [providerId, setProviderId] = useState(
    () => aiProviderByBaseUrl(status.baseUrl)?.id ?? CUSTOM_AI_PROVIDER_ID
  );
  const [showCustomUrl, setShowCustomUrl] = useState(
    () => !aiProviderByBaseUrl(status.baseUrl)
  );
  const [showCustomModel, setShowCustomModel] = useState(() => {
    const matched = aiProviderByBaseUrl(status.baseUrl);
    if (!matched) return true;
    return !aiProviderHasModel(matched.id, status.model);
  });
  const hasKey = status.hasKey;
  const provider = aiProviderById(providerId);
  const visionSupport = aiModelVisionSupport(providerId, model);

  const pickProvider = (id: string) => {
    setProviderId(id);
    setShowCustomModel(false);
    const preset = aiProviderById(id);
    if (!preset || id === CUSTOM_AI_PROVIDER_ID) {
      setShowCustomUrl(true);
      setShowCustomModel(true);
      return;
    }
    setShowCustomUrl(false);
    setBaseUrl(preset.baseUrl);
    setModel(defaultAiModelFor(id));
  };

  const save = useCallback(() => {
    setBusy(true);
    try {
      saveAiConfig({ baseUrl, model, apiKey }, scope);
      setApiKey("");
      pushToast("API 配置已保存到当前浏览器", "success");
    } catch (error) {
      pushToast(error instanceof Error ? error.message : "保存失败", "error");
    } finally {
      setBusy(false);
    }
  }, [apiKey, baseUrl, model, pushToast, scope]);

  const remove = useCallback(() => {
    if (!window.confirm("删除本机保存的 API 密钥？删除后 AI 功能会停止，直到重新填写。")) return;
    clearAiKey(scope);
    setApiKey("");
    pushToast("本机 API 密钥已删除", "success");
  }, [pushToast, scope]);

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <Sparkles className="size-5 text-primary" />
          <div>
            <CardTitle>API 接入</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">AI 识图 / OpenAI 兼容服务 · 密钥只存本机</p>
          </div>
        </div>
        <Badge variant={hasKey ? "success" : "muted"}>{hasKey ? "已配置" : "未配置"}</Badge>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-start gap-3 rounded-xl border border-success/20 bg-success/8 p-3 text-xs leading-5 text-text-secondary">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" />
          <p>
            密钥只保存在当前浏览器（localStorage），不上传学习工作台服务器，不进入数据库或云同步。清除浏览器站点数据会一并删除。
            {scope ? ` 当前按账号「${scope}」隔离保存。` : " 登录后会按账号隔离保存。"}
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <p className="text-xs font-semibold text-text-secondary">服务商</p>
          <div className="flex flex-wrap gap-2">
            {AI_PROVIDER_PRESETS.map((item) => {
              const active = item.id === providerId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => pickProvider(item.id)}
                  className={
                    "inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium transition-colors " +
                    (active
                      ? "border-primary/40 bg-primary/12 text-primary-strong"
                      : "border-border text-muted-foreground hover:border-primary/30 hover:text-foreground")
                  }
                  aria-pressed={active}
                >
                  {item.shortName}
                </button>
              );
            })}
          </div>
          {provider?.note ? (
            <p className="text-[11px] leading-5 text-muted-foreground">{provider.note}</p>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-text-secondary">API Base URL</p>
            {provider && providerId !== CUSTOM_AI_PROVIDER_ID ? (
              <button
                type="button"
                onClick={() => setShowCustomUrl((value) => !value)}
                className="text-[11px] font-medium text-muted-foreground hover:text-foreground"
              >
                {showCustomUrl ? "使用预设地址" : "手动修改"}
              </button>
            ) : null}
          </div>
          {showCustomUrl ? (
            <input
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder={DEFAULT_AI_BASE_URL}
              autoComplete="off"
              spellCheck={false}
              className={inputClass}
            />
          ) : (
            <div className="flex h-10 items-center gap-2 rounded-xl border border-border bg-white/6 px-3">
              <ShieldCheck className="size-4 shrink-0 text-success" />
              <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-text-secondary">{baseUrl}</span>
              <span className="shrink-0 rounded-full bg-success/10 px-2 py-0.5 text-[10px] font-semibold text-success">
                已自动填充
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-text-secondary">模型</p>
            {provider && provider.models.length > 0 ? (
              <button
                type="button"
                onClick={() => setShowCustomModel((value) => !value)}
                className="text-[11px] font-medium text-muted-foreground hover:text-foreground"
              >
                {showCustomModel ? "使用预设模型" : "自定义模型"}
              </button>
            ) : null}
          </div>
          {provider && provider.models.length > 0 && !showCustomModel ? (
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className={inputClass}
              aria-label="选择模型"
            >
              {provider.models.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label} · {item.id}
                </option>
              ))}
            </select>
          ) : (
            <input
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder={DEFAULT_AI_MODEL}
              autoComplete="off"
              spellCheck={false}
              className={inputClass}
            />
          )}
          {visionSupport === false ? (
            <p className="text-[11px] leading-5 text-accent-strong">
              当前模型标注为文本模型，AI 识图可能不可用；请改选带“识图”说明的模型。
            </p>
          ) : null}
        </div>

        <label className="flex flex-col gap-1.5 text-xs font-semibold text-text-secondary">
          API Key
          <div className="relative">
            <KeyRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type={showKey ? "text" : "password"}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={hasKey ? "已保存 · 留空表示不修改" : "sk-…"}
              autoComplete="new-password"
              spellCheck={false}
              className={inputClass + " pl-9 pr-10"}
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-white/10 hover:text-foreground"
              aria-label={showKey ? "隐藏密钥" : "显示密钥"}
            >
              {showKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={save} loading={busy}>
            <Save className="size-4" /> 保存到本机
          </Button>
          {hasKey ? (
            <Button variant="outline" onClick={remove}>
              <Trash2 className="size-4" /> 删除本机密钥
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
