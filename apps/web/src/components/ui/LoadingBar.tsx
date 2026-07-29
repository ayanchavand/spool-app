export interface LoadingBarProps {
  visible: boolean;
}

export function LoadingBar({ visible }: LoadingBarProps) {
  if (!visible) return null;

  return (
    <div className="rv-loading-bar" role="progressbar" aria-label="Loading library data" aria-busy="true">
      <div className="rv-loading-bar-fill" />
    </div>
  );
}
