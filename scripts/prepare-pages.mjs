import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
const clientDir = resolve(root, "dist/client");
const workerDir = resolve(root, "dist/plenariocaotico");
const workerFile = resolve(workerDir, "index.js");
const pagesDir = resolve(root, "dist/pages");

if (!existsSync(clientDir)) {
  throw new Error("dist/client não encontrado. Rode `npm run build` primeiro.");
}
if (!existsSync(workerFile)) {
  throw new Error("dist/plenariocaotico/index.js não encontrado. Rode `npm run build` primeiro.");
}

// Never leave plaintext .dev.vars inside dist/ build output
const leakedDevVars = resolve(workerDir, ".dev.vars");
if (existsSync(leakedDevVars)) {
  rmSync(leakedDevVars, { force: true });
}

rmSync(pagesDir, { recursive: true, force: true });
mkdirSync(pagesDir, { recursive: true });
cpSync(clientDir, pagesDir, { recursive: true });

const assetsIgnore = resolve(pagesDir, ".assetsignore");
if (existsSync(assetsIgnore)) {
  rmSync(assetsIgnore, { force: true });
}

cpSync(workerFile, resolve(pagesDir, "_worker.js"));

// Route ONLY /api/* through _worker.js so Cloudflare Pages serves /avatars/* and static assets directly at edge!
writeFileSync(
  resolve(pagesDir, "_routes.json"),
  JSON.stringify({ version: 1, include: ["/api/*"], exclude: [] }, null, 2) + "\n",
  "utf8"
);

console.log("[prepare-pages] Pacote pronto em dist/pages/ (client + _worker.js + _routes.json + _headers)");
