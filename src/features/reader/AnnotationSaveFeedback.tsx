import { useEffect, useState } from "react";
import { ControlHint } from "@research-assistant/workbench-sdk/overlay";
import type { AnnotationSaveState } from "./annotations/AnnotationController";

export const DEFAULT_SAVING_FEEDBACK_DELAY_MS = 450;

/** Successful and fast saves stay quiet; slow saves and recoverable failures remain visible. */
export function AnnotationSaveFeedback({ state, error, onRetry, savingDelayMs = DEFAULT_SAVING_FEEDBACK_DELAY_MS }: {
  readonly state: AnnotationSaveState;
  readonly error: string | undefined;
  readonly onRetry: () => void;
  readonly savingDelayMs?: number;
}): React.JSX.Element | null {
  const [showSaving, setShowSaving] = useState(false);

  useEffect(() => {
    if (state !== "saving") {
      setShowSaving(false);
      return;
    }
    if (savingDelayMs <= 0) {
      setShowSaving(true);
      return;
    }
    const timer = window.setTimeout(() => setShowSaving(true), savingDelayMs);
    return () => window.clearTimeout(timer);
  }, [savingDelayMs, state]);

  if (state === "saved") return null;
  if (state === "saving" && !showSaving) return null;
  return <div aria-live="polite" className={`annotation-save-state ${state}`}>
    <ControlHint content={error}><span>{state === "saving" ? "正在保存…" : state === "dirty" ? "有未保存更改" : state === "conflict" ? "版本冲突，需重试" : "保存失败"}</span></ControlHint>
    {(state === "failed" || state === "conflict") && <button onClick={onRetry} type="button">重试</button>}
  </div>;
}
