import React from "react";
import { Loader2, CheckCircle2, AlertCircle, X } from "lucide-react";
import { Button } from "../../../components/ui";

interface InlineImportProgressProps {
  status: "idle" | "preparing" | "uploading" | "done" | "error";
  percent: number;
  title: string;
  subtitle?: string;
  onCancel?: () => void;
  onDone?: () => void;
  doneLabel?: string;
}

export function InlineImportProgress({
  status,
  percent,
  title,
  subtitle,
  onCancel,
  onDone,
  doneLabel = "Done",
}: InlineImportProgressProps) {
  if (status === "idle") return null;

  const isDone = status === "done";
  const isError = status === "error";

  return (
    <div className="flex flex-col gap-4 p-5 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-2)] shadow-[var(--shadow-md)] animate-[rv-fade-in_0.2s_ease-out]">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
              isDone
                ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
                : isError
                ? "bg-rose-500/15 border-rose-500/30 text-rose-400"
                : "bg-[var(--accent-muted)] border-[var(--accent-border)] text-[var(--accent)]"
            }`}
          >
            {isDone ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : isError ? (
              <AlertCircle className="w-5 h-5" />
            ) : (
              <Loader2 className="w-5 h-5 animate-spin" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h4 className="text-sm font-bold text-[var(--text-primary)] truncate">
              {title}
            </h4>
            {subtitle && (
              <p className="text-xs text-[var(--text-secondary)] font-mono truncate mt-0.5">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        {!isDone && (
          <span className="font-mono text-sm font-bold text-[var(--accent)] shrink-0">
            {percent}%
          </span>
        )}
      </div>

      {/* Progress Track */}
      {!isDone && (
        <div className="w-full h-2 rounded-full bg-[var(--surface-3)] overflow-hidden border border-[var(--border-subtle)]">
          <div
            className="h-full rounded-full bg-[var(--accent)] transition-all duration-200 ease-out"
            style={{ width: `${Math.max(5, percent)}%` }}
          />
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center justify-end gap-2 pt-1">
        {onCancel && !isDone && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onCancel}
            className="text-xs text-rose-400 hover:text-rose-300"
          >
            Cancel Upload
          </Button>
        )}
        {onDone && isDone && (
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={onDone}
            className="text-xs font-bold"
          >
            {doneLabel}
          </Button>
        )}
      </div>
    </div>
  );
}
