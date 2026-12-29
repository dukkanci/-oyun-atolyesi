#!/usr/bin/env node
// Oyun Atölyesi — src/ dosyalarını tek bir yayın dosyasında (dist/index.html) birleştirir.
// Kullanım:  node build.cjs          → dist/index.html üretir (önce kuralları denetler)
//            node build.cjs --check  → sadece denetler, dosya yazmaz
// Bağımlılık yok; sadece Node.js gerekir.
const fs = require("fs"), path = require("path");

const ROOT = __dirname;
const SRC = path.join(ROOT, "src");
const OUT = path.join(ROOT, "dist", "index.html");
// Yayındaki sayfa CRLF satır sonlarıyla yayınlandı; çıktı bayt bayt aynı kalsın diye CRLF yazıyoruz.
const EOL = "\r\n";

// İzin verilen dış kaynaklar. Script'ler sadece bu CDN'lerden ve sabit sürümle yüklenebilir.
const SCRIPT_HOSTS = ["cdnjs.cloudflare.com", "cdn.jsdelivr.net", "unpkg.com", "cdn.tailwindcss.com", "code.jquery.com", "www.gstatic.com", "www.gstatic.cn"];
const STYLE_HOSTS = ["fonts.googleapis.com"];
const PRECONNECT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com", "www.gstatic.com"];

// CDN URL'ler için sürüm kontrolü - tam sürüm ile yazılmalı
const CDN_URLS = [
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.8/dist/umd/supabase.js",
  "https://cdn.jsdelivr.net/npm/prosemirror-state@1.4.3/dist/prosemirror-state.js",
  "https://cdn.jsdelivr.net/npm/prosemirror-view@1.37.1/dist/prosemirror-view.js",
  "https://cdn.jsdelivr.net/npm/prosemirror-model@1.24.1/dist/prosemirror-model.js",
  "https://cdn.jsdelivr.net/npm/prosemirror-schema-basic@1.2.3/dist/prosemirror-schema-basic.js",
  "https://cdn.jsdelivr.net/npm/prosemirror-commands@1.6.2/dist/prosemirror-commands.js",
  "https://cdn.jsdelivr.net/npm/prosemirror-keymap@1.2.2/dist/prosemirror-keymap.js",
  "https://cdn.jsdelivr.net/npm/prosemirror-history@1.4.1/dist/prosemirror-history.js",
  "https://cdn.jsdelivr.net/npm/prosemirror-inputrules@1.4.0/dist/prosemirror-inputrules.js",
  "https://cdn.jsdelivr.net/npm/@tiptap/core@2.11.3/dist/index.umd.js",
  "https://cdn.jsdelivr.net/npm/@tiptap/starter-kit@2.11.3/dist/index.umd.js",
  "https://cdn.jsdelivr.net/npm/@tiptap/extension-collaboration@2.11.3/dist/index.umd.js",
  "https://cdn.jsdelivr.net/npm/@tiptap/pm@2.11.3/dist/index.umd.js",
];

const read = f => fs.readFileSync(path.join(SRC, f), "utf8").replace(/\r\n/g, "\n").replace(/^\uFEFF/, "");

// Copy manifest.json, sw.js, and static image assets to dist/
function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(srcPath, destPath);
    else fs.copyFileSync(srcPath, destPath);
  }
}

function copyStaticAssets() {
  const distDir = path.join(ROOT, "dist");
  fs.mkdirSync(distDir, { recursive: true });
  fs.copyFileSync(path.join(SRC, "manifest.json"), path.join(distDir, "manifest.json"));
  fs.copyFileSync(path.join(SRC, "sw.js"), path.join(distDir, "sw.js"));
  const assetsDir = path.join(SRC, "assets");
  if (fs.existsSync(assetsDir)) copyDir(assetsDir, path.join(distDir, "assets"));
}

const APP_MODULES = [
  "app-core.js",
  "app-auth-lobby.js",
  "app-chat.js",
  "app-updates-settings.js",
  "app-notes.js",
];

function readAppBundle() {
  return APP_MODULES.map(read).join("\n");
}

function assemble() {
  const supabaseUrl = process.env.SUPABASE_URL || "";
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || "";
  if (Boolean(supabaseUrl) !== Boolean(supabaseAnonKey)) {
    throw new Error("SUPABASE_URL ve SUPABASE_ANON_KEY birlikte tanımlanmalı.");
  }
  if (supabaseUrl) {
    let parsedSupabaseUrl;
    try {
      parsedSupabaseUrl = new URL(supabaseUrl);
    } catch {
      throw new Error("SUPABASE_URL geçerli bir HTTPS adresi olmalı.");
    }
    if (parsedSupabaseUrl.protocol !== "https:") {
      throw new Error("SUPABASE_URL geçerli bir HTTPS adresi olmalı.");
    }
  }
  const supabaseConfig = JSON.stringify({ url: supabaseUrl, anonKey: supabaseAnonKey }).replace(/</g, "\\u003c");
  const parts = [
    read("head.html"),
    '<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.8/dist/umd/supabase.js"></script>\n',
    "<script>window.ATOLYE_SUPABASE_CONFIG = " + supabaseConfig + ";</script>\n",
    "<style>\n", read("styles.css"), "</style>\n",
    read("body.html"),
    "<script>\n", read("utils.js"), "</script>\n",
    "<script>\n", read("mock.js"), "</script>\n",
    "<script>\n", read("supabase.js"), "</script>\n",
    "<script>\n", read("supabase-cloud.js"), "</script>\n",
    // y-deps-bundled.js MUST load FIRST - it defines Y and YWebsocket globals
    "<script>\n", read("y-deps-bundled.js"), "</script>\n",
    // These files depend on Y and YWebsocket being global
    "<script>\n", read("yjs-client.js"), "</script>\n",
    "<script>\n", read("yjs-store.js"), "</script>\n",
    "<script>\n", read("tiptap-editor.js"), "</script>\n",
    "<script>\n", readAppBundle(), "</script>\n",
    "\n</body></html>",
  ];
  return parts.join("").replace(/\n/g, EOL);
}

function check(html, js) {
  const errs = [];
  const host = u => { try { return new URL(u).hostname; } catch { return ""; } };

  for (const m of html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']?([^"'\s>]+)/gi)) {
    const u = m[1];
    // Allow local files (relative paths without protocol)
    if (!/^https?:/i.test(u)) {
      continue; // Local file, skip checks
    }
    if (!SCRIPT_HOSTS.includes(host(u))) {
      errs.push("İzin verilmeyen script kaynağı: " + u);
    }
    // Sürüm sabitlenmeli: paket@1.2.3 ya da /1.2.3/ biçiminde tam sürüm olmalı (react@18 gibi yarım sürüm olmaz).
    else if (host(u) !== "cdn.tailwindcss.com" && !/(@|\/)v?\d+\.\d+\.\d+([-.][\w.]+)?(\/|$)/.test(u))
      errs.push("Script sürümü sabit değil (tam sürüm yaz, ör. paket@1.2.3): " + u);
    else if (host(u) === "cdn.tailwindcss.com" && !/\/\d+\.\d+\.\d+/.test(u))
      errs.push("Script sürümü sabit değil: " + u);
  }
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0], href = (tag.match(/\bhref\s*=\s*["']?([^"'\s>]+)/i) || [])[1];
    if (!href || !/^https?:/i.test(href)) continue;
    const rel = ((tag.match(/\brel\s*=\s*["']?([^"'>]+)/i) || [])[1] || "").toLowerCase();
    const ok = rel.includes("stylesheet") ? STYLE_HOSTS : rel.includes("preconnect") ? PRECONNECT_HOSTS : [];
    if (!ok.includes(host(href))) errs.push("İzin verilmeyen dış bağlantı (" + rel + "): " + href);
  }
  if (/@import\s+(url\()?["']?https?:/i.test(html)) errs.push("CSS içinde dış @import kullanılmış.");
  if (/\b(sessionStorage|indexedDB|openDatabase)\b/.test(js))
    errs.push("localStorage dışında tarayıcı depolaması kullanılmış (sessionStorage / IndexedDB yasak).");
  if (/document\.cookie/.test(js)) errs.push("Çerez (document.cookie) kullanılmış.");
  if (/createElement\(\s*["']script["']\s*\)|\bimport\(/.test(js)) errs.push("Dinamik script yükleme kullanılmış.");
  return errs;
}

const html = assemble();
const errs = check(html, readAppBundle());
if (errs.length) {
  console.error("Denetim başarısız:\n - " + errs.join("\n - "));
  process.exit(1);
}
if (process.argv.includes("--check")) {
  console.log("Denetim tamam.");
} else {
  copyStaticAssets();
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, html);
  console.log("dist/index.html yazıldı (" + Buffer.byteLength(html) + " bayt). Denetim tamam.");
}