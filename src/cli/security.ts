import path from "node:path";

export function resolveSafeOutDir(outDir: string, baseDir = process.cwd()): string {
  if (outDir.length === 0 || outDir.includes("\0")) {
    throw new Error("Invalid output directory path.");
  }
  const baseAbs = path.resolve(baseDir);
  const targetAbs = path.resolve(baseAbs, outDir);
  const rel = path.relative(baseAbs, targetAbs);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(
      `Unsafe output directory '${outDir}': path traversal outside '${baseAbs}' is forbidden.`,
    );
  }
  return targetAbs;
}

export function safeStem(inputFile: string): string {
  const base = path.basename(inputFile, path.extname(inputFile));
  if (!/^[a-zA-Z0-9._-]+$/.test(base) || base === "." || base === "..") {
    throw new Error(`Invalid source filename '${inputFile}' for build output.`);
  }
  return base;
}
