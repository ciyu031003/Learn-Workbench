"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToastStore } from "@/store/toast-store";
import { cn } from "@/lib/utils";

export interface EnrollGap {
  skill: string;
  topicId: number | null;
  hours: number;
}

/** 把岗位缺口写进今日计划（Web 端的行动闭环入口）。 */
export function EnrollGapsButton({
  gaps,
  label = "加入今日计划",
  doneLabel = "已在今日计划",
  className,
  size = "sm",
  variant = "secondary",
}: {
  gaps: EnrollGap[];
  label?: string;
  doneLabel?: string;
  className?: string;
  size?: "sm" | "default" | "lg";
  variant?: "default" | "secondary" | "outline" | "ghost";
}) {
  const router = useRouter();
  const pushToast = useToastStore((state) => state.push);
  const [busy, setBusy] = useState(false);
  const [doneSignature, setDoneSignature] = useState<string | null>(null);
  const lock = useRef(false);
  const signature = gaps.map((gap) => `${gap.skill}:${gap.topicId ?? ""}`).join("|");
  const done = doneSignature === signature;

  const enroll = async () => {
    if (lock.current || gaps.length === 0) return;
    lock.current = true;
    setBusy(true);
    try {
      const response = await fetch("/api/jobs/gaps/enroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gaps }),
      });
      const body = (await response.json().catch(() => null)) as { created?: number; error?: string } | null;
      if (!response.ok) throw new Error(body?.error ?? "加入学习计划失败");
      const created = Number(body?.created ?? 0);
      if (created > 0) {
        pushToast(`已加入 ${created} 个学习任务，去今日任务开始吧`, "success");
        setDoneSignature(signature);
        router.refresh();
      } else {
        pushToast("这些任务已经在今日计划里了", "info");
        setDoneSignature(signature);
      }
    } catch (error) {
      pushToast(error instanceof Error ? error.message : "加入学习计划失败", "error");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  return (
    <Button
      type="button"
      size={size}
      variant={done ? "outline" : variant}
      className={cn("shrink-0", className)}
      onClick={enroll}
      loading={busy}
      disabled={gaps.length === 0}
    >
      {done ? <Check className="size-4" /> : <Plus className="size-4" />}
      {done ? doneLabel : label}
    </Button>
  );
}
