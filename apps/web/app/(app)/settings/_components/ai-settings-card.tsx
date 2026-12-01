"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import { Eye, EyeOff, KeyRound, Save, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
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
  const hasKey = status.hasKey;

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

        <label className="flex flex-col gap-1.5 text-xs font-semibold text-text-secondary">
          API Base URL
          <input
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder={DEFAULT_AI_BASE_URL}
            autoComplete="off"
            spellCheck={false}
            className={inputClass}
          />
        </label>

        <label className="flex flex-col gap-1.5 text-xs font-semibold text-text-secondary">
          模型
          <input
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder={DEFAULT_AI_MODEL}
            autoComplete="off"
            spellCheck={false}
            className={inputClass}
          />
        </label>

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
