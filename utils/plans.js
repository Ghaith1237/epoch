// Store complete plans in the private data directory of this Express process.

//
// CONFIGURATION
// filename          - Path to the private plans.json file.
//
// CORE FUNCTIONS
// savePlans()       - Safely persists the updated plans array.
// readPlans()       - Reads, parses and checks stored plans.
// initializePlans() - Creates missing storage and verifies existing data.
//

const fs = require("node:fs");
const path = require("node:path");
const { dataDirectory, writePrivateJson } = require("./privateStorage");

const filename = path.join(dataDirectory, "plans.json");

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

// Exclusive creation preserves existing plans. Verify that the snapshot is readable at startup.
function initializePlans() {
  try {
    fs.writeFileSync(filename, "[]\n", { flag: "wx", mode: 0o600 });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
  readPlans();
}

module.exports = { initializePlans, readPlans, savePlans };
