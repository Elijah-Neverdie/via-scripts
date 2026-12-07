#!/usr/bin/env node
"use strict";

/*
 * Build the Via install file: userscript header, then the vendored
 * NAS and BTSOW libraries, then missav.js without its header.
 * Via installs this one file. It does not @require raw.githubusercontent.com.
 */

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const sourcePath = path.join(root, "missav.js");
const outPath = path.join(root, "dist", "missav.user.js");
const libs = [
  "vendor/nas-xunlei-button.lib.js",
  "vendor/btsow-cold.lib.js"
];

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8").replace(/\r\n/g, "\n");
}

function splitUserscript(source) {
  const start = source.indexOf("// ==UserScript==");
  const endMark = "// ==/UserScript==";
  const end = source.indexOf(endMark);
  if (start !== 0 || end < 0) {
    throw new Error("missav.js must start with a userscript metadata block");
  }
  const header = source.slice(0, end + endMark.length).trimEnd() + "\n";
  const body = source.slice(end + endMark.length).replace(/^\n/, "");
  if (body.indexOf("// ==UserScript==") !== -1) {
    throw new Error("missav.js has more than one userscript metadata block");
  }
  return { header: header, body: body };
}

function bundle() {
  const source = read("missav.js");
  const parts = splitUserscript(source);
  const chunks = [parts.header, ""];
  chunks.push("// Bundled for Via. Libraries are inlined so install does not fetch GitHub.");
  chunks.push("// Order: nas-xunlei-button.lib.js, btsow-cold.lib.js, then the Via script.");
  chunks.push("// Pin and refresh steps: vendor/SOURCE and vendor/README.md.");
  chunks.push("");
  libs.forEach(function (rel) {
    const text = read(rel).trimEnd();
    if (text.indexOf("// ==UserScript==") !== -1) {
      throw new Error(rel + " contains a userscript header and cannot be inlined");
    }
    chunks.push("// ----- " + rel + " -----");
    chunks.push(text);
    chunks.push("");
  });
  chunks.push("// ----- missav.js -----");
  chunks.push(parts.body.trimEnd());
  chunks.push("");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, chunks.join("\n"));
  return outPath;
}

if (require.main === module) {
  const written = bundle();
  process.stdout.write(written + "\n");
}

module.exports = { bundle: bundle, splitUserscript: splitUserscript };
