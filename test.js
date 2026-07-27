// Integration test: load the app in jsdom, simulate interactions,
// and verify the UI adapts (order, mode, predicted goal).
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const classifierJs = fs.readFileSync(path.join(__dirname, "classifier.js"), "utf8");
const appJs = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");

const dom = new JSDOM(html, { runScripts: "outside-only", pretendToBeVisual: true });
const { window } = dom;
global.window = window;
global.document = window.document;
// Minimal localStorage shim
const mem = {};
window.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => (mem[k] = String(v)),
  removeItem: (k) => delete mem[k],
};

// Execute the scripts in order within the window context.
window.eval(classifierJs);
window.eval(appJs);

const doc = window.document;
function clickTool(id) {
  const card = doc.querySelector('.card[data-tool="' + id + '"]');
  if (!card) throw new Error("card not found: " + id);
  card.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
}
function firstCardId() {
  return doc.querySelector(".card").dataset.tool;
}

let pass = 0, fail = 0;
function assert(cond, msg) {
  if (cond) { pass++; console.log("  PASS:", msg); }
  else { fail++; console.log("  FAIL:", msg); }
}

console.log("Test 1: usage ranking moves a used tool to the top");
const before = firstCardId();
for (let i = 0; i < 4; i++) clickTool("glossary");
assert(firstCardId() === "glossary", "glossary rose to first after repeated use (was '" + before + "')");

console.log("Test 2: intent classifier predicts a goal from study actions");
doc.getElementById("resetBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
clickTool("read"); clickTool("flashcards"); clickTool("notes");
const intent = doc.getElementById("intentChip").textContent;
assert(/Study/i.test(intent), "predicted Study goal after read+flashcards+notes (got '" + intent + "')");

console.log("Test 3: expertise mode escalates with heavy advanced use");
doc.getElementById("resetBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
for (let i = 0; i < 12; i++) { clickTool("progress"); clickTool("history"); clickTool("goals"); }
const mode = doc.body.dataset.mode;
assert(mode === "expert", "mode escalated to expert under heavy advanced use (got '" + mode + "')");

console.log("Test 4: expert mode hides card descriptions (density adaptation)");
const hasDesc = !!doc.querySelector(".card-desc");
assert(!hasDesc, "descriptions hidden in expert mode");

console.log("\nResult: " + pass + " passed, " + fail + " failed");
process.exit(fail === 0 ? 0 : 1);
