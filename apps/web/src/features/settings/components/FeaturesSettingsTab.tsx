import React from "react";
import { useToast } from "../../../components/ui";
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
        ? `${name} is now enabled.`
        : `${name} is now hidden.`,
    });
  };

  return (
    <div className="border border-[var(--border-default)] bg-[var(--surface-1)] divide-y divide-[var(--border-subtle)]">
      {APP_FEATURES.map((feature) => {
        const isEnabled = isFeatureEnabled(feature.id);

        return (
          <div
            key={feature.id}
            className="flex items-center justify-between gap-4 p-4 hover:bg-[var(--surface-2)] transition-colors"
          >
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-semibold text-[var(--text-primary)] tracking-tight">
                  {feature.name}
                </span>
                {feature.badge && (
                  <span className="font-mono text-[9px] uppercase tracking-wider px-1.5 py-0.2 bg-[var(--surface-3)] text-[var(--text-tertiary)] border border-[var(--border-subtle)]">
                    {feature.badge}
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--text-tertiary)] leading-normal max-w-xl">
                {feature.description}
              </p>
            </div>

            <button
              type="button"
              onClick={() => handleToggle(feature.id, feature.name)}
              aria-pressed={isEnabled}
              aria-label={`Toggle ${feature.name}`}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-none border transition-colors duration-150 items-center ${
                isEnabled
                  ? "bg-[var(--accent)] border-[var(--accent)]"
                  : "bg-[var(--surface-3)] border-[var(--border-default)]"
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-none transition duration-150 ${
                  isEnabled
                    ? "translate-x-4 bg-[var(--accent-text)]"
                    : "translate-x-0.5 bg-[var(--text-tertiary)]"
                }`}
              />
            </button>
          </div>
        );
      })}
    </div>
  );
}
