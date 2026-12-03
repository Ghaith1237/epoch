// Update only the signed-in account and coordinate deletion of its private plans.

//
// VALIDATION AND SECURITY HELPERS
// fail()                       - Throws an HTTP-friendly error.
// requireFields()              - Requires exact request properties.
// accountDetails()             - Returns safe account information.
// verifyCurrentPassword()      - Verifies the current password.
// readCurrentAccountForWrite() - Rechecks account after async operations.
//
// ROUTER AND SESSION MANAGEMENT
// createAccountRouter() - Creates the authenticated account API.
// signOut()             - Destroys session, clears cookie and
//                         returns redirect destination.
//
// ACCOUNT ROUTES (/api/account)
// GET    /            - Retrieve account settings.
// PATCH  /name        - Change display name.
// PATCH  /leaderboard - Update leaderboard participation.
// PATCH  /email       - Verify password and change email.
// PATCH  /password    - Change password hash, increment
//                       sessionVersion and sign out.
// DELETE /            - Verify password, delete account and plans.
//
// ERROR HANDLER
// Returns expected validation errors and hides internal errors.
//

const express = require("express");
const bcrypt = require("bcryptjs");
const {
  requireLogin,
  verifyCsrf,
  textField,
  normalizeEmail,
  validEmail,
  passwordError,
  passwordCost,
} = require("../auth");
const { readUsers, writeUsers } = require("../utils/users");
const { removeAccount } = require("../utils/accountDeletion");

// -- Validation and private responses --
function fail(message, status = 400) {
  throw Object.assign(new Error(message), { publicStatus: status });
}

// Each endpoint controls which properties the browser is allowed to supply.
function requireFields(body, names) {
  if (
    !body ||
    Object.keys(body).length !== names.length ||
    !names.every((name) => Object.hasOwn(body, name))
  )
    fail("Unexpected or missing fields.");
}

// Send only the settings page's fields. Password hashes stay on the server.
function accountDetails(account) {
  return {
    name: account.name,
    email: account.email,
    leaderboardEnabled: account.leaderboardEnabled === true,
  };
}

// Require the current credential for sensitive changes even when a session exists.
async function verifyCurrentPassword(account, value) {
  const password = textField(value);
  if (
    !password ||
    bcrypt.truncates(password) ||
    !(await bcrypt.compare(password, account.passwordHash))
  ) {
    fail("The current password is incorrect.");
  }
}

// Re-read after bcrypt yields. A concurrent password change or deletion must
// invalidate this request before it can write anything.
function readCurrentAccountForWrite(request) {
  const users = readUsers();
  const account = users.find((user) => user.id === request.session.userId);
  if (!account || account.passwordHash !== request.account.passwordHash) {
    fail("Your account changed. Sign in again.", 401);
  }
  return { users, account };
}

// These endpoints act on the session account and never take an account ID from the URL.
function createAccountRouter(cookieName, cookieOptions) {
  const router = express.Router();
  router.use((request, response, next) => {
    response.set("Cache-Control", "no-store");
    next();
  });
  router.use(requireLogin);
  router.get("/", (request, response) =>
    response.json(accountDetails(request.account)),
  );
  router.use(verifyCsrf, express.json({ limit: "8kb" }));

  // -- Profile and participation updates --
  router.patch("/name", (request, response) => {
    requireFields(request.body, ["name"]);
    const name = textField(request.body.name).trim();
    if (!name || name.length > 80)
      fail("Enter a name between 1 and 80 characters.");
    const { users, account } = readCurrentAccountForWrite(request);
    account.name = name;
    writeUsers(users);
    response.json(accountDetails(account));
  });

  // Opt-in requires an explicit boolean. Older records without the field read as false.
  router.patch("/leaderboard", (request, response) => {
    requireFields(request.body, ["leaderboardEnabled"]);
    const { leaderboardEnabled } = request.body;
    if (typeof leaderboardEnabled !== "boolean")
      fail("Choose whether to appear on the leaderboard.");
    const { users, account } = readCurrentAccountForWrite(request);
    account.leaderboardEnabled = leaderboardEnabled;
    writeUsers(users);
    response.json({ leaderboardEnabled });
  });

  // Keep the account ID stable so changing the login address preserves plan ownership.
  router.patch("/email", async (request, response) => {
    requireFields(request.body, ["email", "currentPassword"]);
    const email = normalizeEmail(request.body.email);
    if (!validEmail(email)) fail("Enter a valid email address.");
    await verifyCurrentPassword(request.account, request.body.currentPassword);
    const { users, account } = readCurrentAccountForWrite(request);
    if (users.some((user) => user.id !== account.id && user.email === email)) {
      fail("That email is already registered.", 409);
    }
    account.email = email;
    writeUsers(users);
    response.json(accountDetails(account));
  });

  // -- Session invalidation and account deletion --
  function signOut(request, response, redirect) {
    request.session.destroy(() => {
      // The account version or missing record blocks access even if cleanup fails.
      response.clearCookie(cookieName, cookieOptions);
      response.json({ redirect });
    });
  }

  // Change the hash and session version together so earlier sessions expire.
  router.patch("/password", async (request, response) => {
    requireFields(request.body, [
      "currentPassword",
      "password",
      "confirmPassword",
    ]);
    const password = textField(request.body.password);
    const error = passwordError(
      password,
      textField(request.body.confirmPassword),
    );
    if (error) fail(error);
    await verifyCurrentPassword(request.account, request.body.currentPassword);
    const passwordHash = await bcrypt.hash(password, passwordCost);
    const { users, account } = readCurrentAccountForWrite(request);
    account.passwordHash = passwordHash;
    account.sessionVersion = (account.sessionVersion ?? 0) + 1;
    writeUsers(users);
    signOut(request, response, "/login");
  });

  // The recovery helper coordinates both JSON files before the session ends.
  router.delete("/", async (request, response) => {
    requireFields(request.body, ["currentPassword", "confirmed"]);
    if (request.body.confirmed !== true)
      fail("Confirm permanent account deletion.");
    await verifyCurrentPassword(request.account, request.body.currentPassword);
    const { users, account } = readCurrentAccountForWrite(request);
    removeAccount(users, account);
    signOut(request, response, "/");
  });

  // Only expected validation errors are safe to return. Log unexpected storage errors locally.
  router.use((error, request, response, next) => {
    if (response.headersSent) return next(error);
    if (error.publicStatus)
      return response.status(error.publicStatus).json({ error: error.message });
    if (
      error.type === "entity.parse.failed" ||
      error.type === "entity.too.large"
    ) {
      return response
        .status(error.status)
        .json({ error: "Invalid account request." });
    }
    console.error("Account request failed:", error.message);
    response
      .status(500)
      .json({
        error: "Could not save your account changes. Please try again.",
      });
  });
  return router;
}

module.exports = { createAccountRouter };
