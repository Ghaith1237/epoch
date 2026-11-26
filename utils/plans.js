// Store complete plans in the private data directory of this Express process.
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const filename = path.join(__dirname, "../data/plans.json");

// Atomic replacement keeps the previous file intact if writing fails.
function writePrivateJson(destination, data) {
  const temporary = destination + "." + randomUUID() + ".tmp";
  try {
    // Exclusive creation and owner-only permissions protect the private temporary file.
    fs.writeFileSync(temporary, JSON.stringify(data) + "\n", { flag: "wx", mode: 0o600 });
    fs.renameSync(temporary, destination);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

// Plan routes replace the full snapshot after authorization and validation succeed.
function savePlans(plans) {
  writePrivateJson(filename, plans);
}

// Reject unexpected storage shapes instead of treating damaged data as an empty planner.
function readPlans() {
  const plans = JSON.parse(fs.readFileSync(filename, "utf8"));
  if (!Array.isArray(plans)) throw new Error("Invalid plan storage");
  return plans;
}

// User storage creates the directory first. Only initialize a missing file.
function initializePlans() {
  try {
    fs.writeFileSync(filename, "[]\n", { flag: "wx", mode: 0o600 });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
}

module.exports = { initializePlans, readPlans, savePlans, writePrivateJson };
