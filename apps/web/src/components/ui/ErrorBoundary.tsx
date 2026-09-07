import React, { Component, ErrorInfo, ReactNode } from "react";
import { AlertTriangle, RefreshCw, Home } from "lucide-react";

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
  onReset?: () => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public override state: State = {
    hasError: false,
    error: null,
    errorInfo: null,
  };

  public static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  public override componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught error in ErrorBoundary:", error, errorInfo);
    this.setState({ errorInfo });
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
    if (this.props.onReset) {
      this.props.onReset();
    }
  };

  private handleGoHome = () => {
    this.handleReset();
    window.location.hash = "#/";
  };

  public override render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center min-h-[350px] h-full p-8 text-center bg-[var(--surface-1)] border border-[var(--color-danger-border)] rounded-xl m-4 backdrop-blur-md shadow-lg">
          <div className="flex items-center justify-center w-14 h-14 rounded-full bg-[var(--color-danger-bg)] border border-[var(--color-danger-border)] mb-4 text-[var(--color-danger)] animate-pulse">
            <AlertTriangle size={28} />
          </div>

          <h3 className="text-xl font-bold text-[var(--text-primary)] mb-2">
            {this.props.fallbackTitle || "Something went wrong in this view"}
          </h3>

          <p className="text-sm text-[var(--text-secondary)] max-w-md mb-6 leading-relaxed">
            An unexpected error occurred while rendering. You can try refreshing the view or navigating back to the home view.
          </p>

          {this.state.error && (
            <div className="w-full max-w-lg mb-6 p-3 rounded-lg bg-[var(--surface-0)] border border-[var(--border-subtle)] text-left">
              <p className="text-xs font-mono text-[var(--color-danger)] font-semibold mb-1 truncate">
                {this.state.error.toString()}
              </p>
              {this.state.errorInfo?.componentStack && (
                <pre className="text-[11px] font-mono text-[var(--text-ghost)] max-h-28 overflow-y-auto whitespace-pre-wrap no-scrollbar">
                  {this.state.errorInfo.componentStack.trim()}
                </pre>
              )}
            </div>
          )}

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={this.handleReset}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-[var(--surface-3)] hover:bg-[var(--surface-4)] text-[var(--text-primary)] border border-[var(--border-default)] transition-all cursor-pointer"
            >
              <RefreshCw size={14} />
              <span>Retry View</span>
            </button>

            <button
              type="button"
              onClick={this.handleGoHome}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-text)] font-semibold transition-all cursor-pointer shadow-md"
            >
              <Home size={14} />
              <span>Back to Library</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
