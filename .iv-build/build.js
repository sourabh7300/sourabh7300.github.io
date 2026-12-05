/* IdeaVeda /app build: source.html (importmap + esm.sh + Tailwind CDN) -> ideaveda-app.html
   with one bundled module and one inlined stylesheet.

   Why: the shipped page asked the browser for 246 separate esm.sh modules and compiled
   Tailwind from a CDN at runtime. On a phone that is a blank screen for ~50 seconds, which
   is what "site nahi chal rahi" looked like. Run: node .iv-build/build.js */
"use strict";
const fs = require("fs");
const path = require("path");
const esbuild = require("esbuild");
const postcss = require("postcss");

const dir = __dirname;
const root = path.join(dir, "..");

async function main() {
const source = fs.readFileSync(path.join(dir, "source.html"), "utf8");
const mod = source.match(/<script type="module">([\s\S]*?)<\/script>/);
if (!mod) throw new Error("module script not found in source.html");
const entry = path.join(dir, "entry.js");
fs.writeFileSync(entry, mod[1]);

esbuild.buildSync({
  entryPoints: [entry],
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2020",
  define: { "process.env.NODE_ENV": "\"production\"" },
  outfile: path.join(dir, "app.bundle.js"),
  logLevel: "warning"
});

const twConfig = require(path.join(dir, "tailwind.config.js"));
const inCss = fs.readFileSync(path.join(dir, "in.css"), "utf8");
const builtCss = await postcss([require("tailwindcss")(twConfig)]).process(inCss, { from: undefined });
const css = esbuild.transformSync(builtCss.css, { loader: "css", minify: true }).code;

const js = fs.readFileSync(path.join(dir, "app.bundle.js"), "utf8");

let html = source;
html = html.replace(/<script type="importmap">[\s\S]*?<\/script>\r?\n?/, "");
html = html.replace(
  /<script src="https:\/\/cdn\.tailwindcss\.com"><\/script>/,
  "<style>/* bundled Tailwind — no CDN, no runtime compile */\n" + css + "</style>"
);
html = html.replace(/<script type="module">[\s\S]*?<\/script>/, () => "<script type=\"module\">\n" + js + "\n</script>");

if (/cdn\.tailwindcss\.com|esm\.sh/.test(html)) throw new Error("external runtime dependency still present");
fs.writeFileSync(path.join(root, "ideaveda-app.html"), html);
const kb = (n) => Math.round(n / 1024) + " KB";
console.log("built ideaveda-app.html — js " + kb(js.length) + ", css " + kb(css.length) + ", html " + kb(html.length));

}
main().catch((e) => { console.error(e.message); process.exit(1); });
