import React from "react";
import {
  Sparkles,
  Shield,
  Flame,
  Box,
  Pin,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Sliders,
  Check,
  EyeOff,
} from "lucide-react";
import { Badge, Button, useToast } from "../../../components/ui";
import { useFeatures, APP_FEATURES, type FeatureId } from "../../../lib/featuresContext";
import type { TabType } from "../types";

interface FeaturesSettingsTabProps {
  onNavigateTab?: (tab: TabType) => void;
}

export function FeaturesSettingsTab({ onNavigateTab }: FeaturesSettingsTabProps) {
  const { features, toggleFeature, isFeatureEnabled } = useFeatures();
  const { showToast } = useToast();

  const handleToggle = (id: FeatureId, name: string) => {
    const nextState = !features[id];
    toggleFeature(id);
    showToast({
      type: nextState ? "success" : "info",
      title: `${name} ${nextState ? "Enabled" : "Disabled"}`,
      message: nextState
        ? `${name} tools and buttons are now available across the app.`
        : `${name} buttons and controls have been removed from the UI.`,
    });
  };

  const activeCount = Object.values(features).filter(Boolean).length;

  return (
    <div className="rv-glass p-6 md:p-8 space-y-6 rounded-3xl border border-white/[0.08] shadow-2xl backdrop-blur-2xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1">
          <h3 className="text-lg font-bold text-white flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-[var(--accent)]" />
            Modular App Features & Tools
          </h3>
          <p className="text-xs text-[var(--text-tertiary)] max-w-xl">
            Enable or disable individual application toolsets. Turning a feature off completely removes its buttons, badges, and controls across the app for a clean, distraction-free experience.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Badge
            variant="default"
            className="text-xs font-mono px-3 py-1 bg-white/[0.04] border-white/10 text-white/80"
          >
            {activeCount} of {APP_FEATURES.length} Active
          </Badge>
        </div>
      </div>

      {/* Feature Cards List */}
      <div className="grid gap-4 md:grid-cols-1">
        {APP_FEATURES.map((feature) => {
          const isEnabled = isFeatureEnabled(feature.id);
          const Icon = feature.icon;
          const isCensoring = feature.id === "censoring";

          return (
            <div
              key={feature.id}
              className={`rounded-2xl border transition-all duration-200 p-5 ${
                isEnabled
                  ? "border-white/[0.12] bg-surface-2/90 shadow-md"
                  : "border-white/[0.04] bg-white/[0.01] opacity-75 hover:opacity-100"
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                {/* Left: Icon & Info */}
                <div className="flex items-start gap-4 min-w-0">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                      isEnabled
                        ? isCensoring
                          ? "bg-cyan-500/15 border-cyan-500/30 text-cyan-400 shadow-[0_0_15px_rgba(6,182,212,0.2)]"
                          : "bg-[var(--accent-subtle)] border-[var(--border-default)] text-[var(--accent)]"
                        : "bg-white/[0.03] border-white/10 text-white/40"
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h4 className="text-sm font-bold text-white tracking-tight">
                        {feature.name}
                      </h4>
                      {feature.badge && (
                        <span className="font-mono text-[9px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/[0.06] text-[var(--text-tertiary)] border border-white/10 font-bold">
                          {feature.badge}
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full border ${
                          isEnabled
                            ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                            : "bg-zinc-500/10 text-zinc-400 border-zinc-500/20"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            isEnabled ? "bg-emerald-400 animate-pulse" : "bg-zinc-500"
                          }`}
                        />
                        {isEnabled ? "Enabled" : "Disabled"}
                      </span>
                    </div>

                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      {feature.description}
                    </p>

                    {/* Disapplied / Active explanation note */}
                    {!isEnabled ? (
                      <div className="flex items-start gap-2 pt-1 text-[11px] text-amber-300/90 font-mono bg-amber-500/10 border border-amber-500/20 rounded-xl px-3 py-2">
                        <EyeOff className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-400" />
                        <span>{feature.disappliedEffect}</span>
                      </div>
                    ) : isCensoring ? (
                      <div className="flex items-center justify-between gap-3 pt-1 text-[11px] text-cyan-300/90 bg-cyan-950/30 border border-cyan-500/20 rounded-xl px-3 py-2">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                          <span>
                            Censor buttons active across Media Wall, Lightbox, Video Browser, and Organizer.
                          </span>
                        </div>
                        {onNavigateTab && (
                          <button
                            type="button"
                            onClick={() => onNavigateTab("censor")}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-300 hover:text-white underline underline-offset-2 shrink-0 cursor-pointer"
                          >
                            <span>Configure AI Censor Tab</span>
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    ) : null}
                  </div>
                </div>

                {/* Right: Toggle Switch */}
                <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-start gap-2 shrink-0 pt-1">
                  <button
                    type="button"
                    onClick={() => handleToggle(feature.id, feature.name)}
                    aria-pressed={isEnabled}
                    aria-label={`Toggle ${feature.name}`}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      isEnabled
                        ? isCensoring
                          ? "bg-cyan-500 shadow-[0_0_12px_rgba(6,182,212,0.5)]"
                          : "bg-[var(--accent)]"
                        : "bg-white/10 hover:bg-white/20"
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-black shadow-lg ring-0 transition duration-200 ease-in-out ${
                        isEnabled ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom info banner */}
      <div className="flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4 text-xs text-[var(--text-tertiary)]">
        <Sliders className="h-4 w-4 text-[var(--accent)] shrink-0" />
        <p>
          Preferences are automatically saved to your local browser environment. You can toggle any feature on or off at any time.
        </p>
      </div>
    </div>
  );
}
