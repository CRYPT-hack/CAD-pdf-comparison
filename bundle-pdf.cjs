// Rebuild the offline PDF writer from locally installed CommonJS dependencies.
const fs = require("node:fs"),
  path = require("node:path"),
  zlib = require("node:zlib");
const ids = new Map(),
  modules = [],
  notices = new Map();
function add(file) {
  if (ids.has(file)) return ids.get(file);
  const id = ids.size;
  ids.set(file, id);
  let root = path.dirname(file);
  while (!fs.existsSync(path.join(root, "package.json"))) {
    if (root === path.dirname(root)) throw new Error(file);
    root = path.dirname(root);
  }
  if (!notices.has(root)) {
    const { name, version } = require(path.join(root, "package.json"));
    const license = fs
      .readdirSync(root)
      .filter((n) => /^(LICENSE|CopyrightNotice)(\.|$)/i.test(n));
    if (!license.length) throw new Error("Missing license for " + root);
    notices.set(
      root,
      [
        name + " " + version,
        ...license.map((n) => fs.readFileSync(path.join(root, n), "utf8")),
      ].join("\n"),
    );
    console.log(name, version);
  }
  let src = fs.readFileSync(file, "utf8");
  if (file.endsWith(".json")) src = "module.exports=" + src;
  else
    src = src
      .replace(/^\/\/# sourceMappingURL=.*$/gm, "")
      .replace(
        /\brequire\(\s*['"]([^'"]+)['"]\s*\)/g,
        (_, req) =>
          "__local(" +
          add(require.resolve(req, { paths: [path.dirname(file)] })) +
          ")",
      );
  modules[id] = "function(module,exports,__local){\n" + src + "\n}";
  return id;
}
add(require.resolve("pdf-lib"));
const js =
  "(()=>{const modules=[" +
  modules.join(",\n") +
  `],cache=[];
function load(i){
 if(cache[i])return cache[i].exports;
 const m=cache[i]={exports:{}};
 modules[i](m,m.exports,load);
 return m.exports;
}
window.PDFLib=load(0);
})();`;
fs.mkdirSync("vendor", { recursive: true });
fs.writeFileSync("vendor/pdf-writer.js.gz", zlib.gzipSync(js, { level: 9 }));
fs.writeFileSync(
  "vendor/pdf-writer.LICENSE",
  [...notices.values()].join("\n\n").trimEnd() + "\n",
);
