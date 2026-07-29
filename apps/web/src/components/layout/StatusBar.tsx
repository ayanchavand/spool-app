export interface StatusBarProps {
  videoCount?: number;
  clipCount?: number;
  lastScan?: string;
}

export function StatusBar({ videoCount, clipCount, lastScan }: StatusBarProps) {
  return (
    <footer className="rv-statusbar hidden sm:flex">
      {videoCount !== undefined && (
        <span>{videoCount} video{videoCount !== 1 ? "s" : ""}</span>
      )}
      {clipCount !== undefined && (
        <>
          <span>·</span>
          <span>{clipCount} clip{clipCount !== 1 ? "s" : ""}</span>
        </>
      )}
      {lastScan && (
        <>
          <span>·</span>
          <span>Last scan {lastScan}</span>
        </>
      )}
      <div style={{ flex: 1 }} />
      <span>Reference Vault</span>
    </footer>
  );
}
