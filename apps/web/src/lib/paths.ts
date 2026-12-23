/** One spelling for comparing folder paths: forward slashes, no trailing slash, any case. */
function normalizePath(path: string): string {
  return path.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

export function samePath(a: string, b: string): boolean {
  return normalizePath(a) === normalizePath(b);
}

/** Whether path is root itself or inside it. */
export function isPathWithin(root: string, path: string): boolean {
  return `${normalizePath(path)}/`.startsWith(`${normalizePath(root)}/`);
}
