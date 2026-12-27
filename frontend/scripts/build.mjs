import { lstatSync } from "node:fs";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import path from "node:path";

const require = createRequire(import.meta.url);
const nextBin = path.join(path.dirname(require.resolve("next/package.json")), "dist", "bin", "next");

// Turbopack cannot resolve dependencies when node_modules is a Windows junction.
let linked = false;
try {
  linked = lstatSync(path.join(process.cwd(), "node_modules")).isSymbolicLink();
} catch {
  linked = false;
}

const args = [nextBin, "build", ...(linked ? ["--webpack"] : []), ...process.argv.slice(2)];
const child = spawn(process.execPath, args, { stdio: "inherit" });
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
