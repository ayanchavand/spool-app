import React, { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Sparkles } from "lucide-react";
import { emptyStateVariants, emptyStateItemVariants } from "../../lib/motionTokens";

export interface EmptyStateProps {
  icon?: React.ReactNode;
  illustration?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  suggestions?: string[];
  className?: string;
  showInspiration?: boolean;
}

const INSPIRATIONAL_QUOTES = [
  "Creativity is intelligence having fun.",
  "Every great reference starts with a single clip.",
  "Your personal vault of movement and emotion.",
  "Inspiration strikes when your references are organized.",
];

export function EmptyState({
  icon,
  illustration,
  title,
  description,
  action,
  suggestions,
  className = "",
  showInspiration = false,
}: EmptyStateProps) {
  const [quoteIndex, setQuoteIndex] = useState(0);

  useEffect(() => {
    if (!showInspiration) return;
    const interval = setInterval(() => {
      setQuoteIndex((prev) => (prev + 1) % INSPIRATIONAL_QUOTES.length);
    }, 6000);
    return () => clearInterval(interval);
  }, [showInspiration]);

  const defaultIllustration = (
    <svg width="120" height="120" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" className="rv-empty-illustration-svg">
      <circle cx="60" cy="60" r="50" stroke="var(--border-default)" strokeWidth="2" strokeDasharray="6 6" opacity="0.6" />
      <circle cx="60" cy="60" r="32" fill="var(--accent-subtle)" opacity="0.3" />
      <rect x="42" y="42" width="36" height="36" rx="0" stroke="var(--accent)" strokeWidth="2" fill="var(--surface-3)" />
      <path d="M52 60L58 66L68 54" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );

  return (
    <motion.div
      role="status"
      aria-label={title}
      variants={emptyStateVariants}
      initial="hidden"
      animate="visible"
      className={`rv-empty-state ${className}`}
    >
      <div className="rv-empty-state-halo" aria-hidden="true" />
      <motion.div variants={emptyStateItemVariants}>
        {illustration ? (
          <div className="rv-empty-state-illustration-container">{illustration}</div>
        ) : icon ? (
          <div className="rv-empty-state-icon-container">
            <div className="rv-empty-state-icon">{icon}</div>
          </div>
        ) : (
          <div className="rv-empty-state-illustration-container">{defaultIllustration}</div>
        )}
      </motion.div>

      <motion.div variants={emptyStateItemVariants} className="rv-empty-state-content">
        <h3 className="rv-empty-state-title">{title}</h3>
        {description && <p className="rv-empty-state-description">{description}</p>}
        {showInspiration && (
          <p className="rv-empty-state-quote text-xs text-[var(--accent-hover)] font-medium flex items-center justify-center gap-1.5 mt-1 transition-all duration-500">
            <Sparkles size={12} className="animate-pulse" />
            <span>"{INSPIRATIONAL_QUOTES[quoteIndex]}"</span>
          </p>
        )}
      </motion.div>

      {suggestions && suggestions.length > 0 && (
        <motion.div variants={emptyStateItemVariants} className="flex flex-wrap items-center justify-center gap-2 mt-2 max-w-md">
          {suggestions.map((item, idx) => (
            <span key={idx} className="rv-tag text-[var(--text-caption)] opacity-80">
              {item}
            </span>
          ))}
        </motion.div>
      )}
      {action && (
        <motion.div variants={emptyStateItemVariants} className="rv-empty-state-action">
          {action}
        </motion.div>
      )}
    </motion.div>
  );
}
