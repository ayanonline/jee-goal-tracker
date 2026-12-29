// PreTrack now runs as a Node Web Service (server.js) with zero browser config.js.
// This script verifies JavaScript syntax without generating dist/config.js.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const rootDir = path.resolve(__dirname, "..");

function collectJs(dir) {
    if (!fs.existsSync(dir)) return [];
    const results = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            results.push(...collectJs(full));
        } else if (entry.name.endsWith(".js")) {
            results.push(full);
        }
    }
    return results;
}

const files = [
    path.join(rootDir, "server.js"),
    ...collectJs(path.join(rootDir, "server")),
    ...collectJs(path.join(rootDir, "public", "js")),
    path.join(rootDir, "public", "service-worker.js")
];

for (const file of files) {
    execFileSync(process.execPath, ["--check", file], { stdio: "inherit" });
}

console.log(`Syntax OK (${files.length} JS files). Start the server with: npm start`);
console.log("Note: dist/ and config.js are no longer used. Deploy as a Node Web Service on Render.");
