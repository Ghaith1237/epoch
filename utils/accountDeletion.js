// Recover a two-file account deletion if Express stops between the writes.

//
// CONFIGURATION
// recoveryFile - Path to the temporary account deletion journal.
//
// CORE FUNCTIONS
// recoverAccountDeletion() - Checks interrupted deletions,
//                            restores missing plans if the account
//                            still exists, and removes the journal.
//
// removeAccount()          - Creates recovery journal, deletes the
//                            account and its plans, rolls back failed
//                            deletions and cleans up the journal.
//

const fs = require("node:fs");
const path = require("node:path");
const { readUsers, writeUsers } = require("./users");
const { readPlans, savePlans } = require("./plans");
const { dataDirectory, writePrivateJson } = require("./privateStorage");

const recoveryFile = path.join(dataDirectory, "account-deletion.json");

// The presence of the user record decides whether deletion committed.
function recoverAccountDeletion() {
  if (!fs.existsSync(recoveryFile)) return;
  const { userId, removedPlans } = JSON.parse(
    fs.readFileSync(recoveryFile, "utf8"),
  );
  if (readUsers().some((account) => account.id === userId)) {
    const plans = readPlans();
    // Add back only missing records so a retry cannot produce duplicates.
    const savedIds = new Set(plans.map((plan) => plan.id));
    const missingPlans = removedPlans.filter((plan) => !savedIds.has(plan.id));
    if (missingPlans.length) savePlans(plans.concat(missingPlans));
  }
  fs.unlinkSync(recoveryFile);
}

// Keep only this user's plans in the recovery file. These synchronous operations
// cannot interleave with another request in the same Express process.
function removeAccount(users, account) {
  recoverAccountDeletion();
  const plans = readPlans();
  const removedPlans = plans.filter((plan) => plan.ownerId === account.id);
  // Record recovery data first. If the user write never occurs, startup can put their plans back.
  writePrivateJson(recoveryFile, { userId: account.id, removedPlans });
  try {
    savePlans(plans.filter((plan) => plan.ownerId !== account.id));
    writeUsers(users.filter((user) => user.id !== account.id));
  } catch (error) {
    // Roll back the exact snapshot. If recovery also fails, the journal stays.
    savePlans(plans);
    fs.unlinkSync(recoveryFile);
    throw error;
  }
  try {
    fs.unlinkSync(recoveryFile);
  } catch (error) {
    // Both writes committed. Startup can retry removing the recovery file.
    console.error("Account deletion recovery cleanup failed:", error.message);
  }
}

module.exports = { removeAccount, recoverAccountDeletion };
