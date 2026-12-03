// Account routes, session checks and shared CSRF protection.

//
// INPUT VALIDATION
// textField()         - Ensures input is a string.
// normalizeEmail()    - Trims and lowercases email addresses.
// validEmail()        - Checks email format and length.
// passwordError()     - Validates password length and confirmation.
// registrationError() - Validates all registration fields.
// passwordCost       - Controls bcrypt hashing complexity.
//
// SECURITY & AUTHENTICATION
// csrfToken()        - Generates or retrieves the session's CSRF token.
// verifyCsrf()       - Compares submitted and stored CSRF tokens.
// requireLogin()     - Checks account existence and session validity.
// renderAuthForm()   - Renders auth forms with CSRF token and errors.
//
// AUTHENTICATION ROUTER
// createAuthRouter() - Creates and returns the authentication router.
//
// GET  /register  - Displays registration form.
// POST /register  - Validates input, hashes password and saves account.
// GET  /login     - Displays login form.
// POST /login     - Verifies credentials and creates a fresh session.
// GET  /dashboard - Verifies authentication and renders dashboard.
// POST /logout    - Destroys session and clears browser cookie.
//

const express = require("express");
const bcrypt = require("bcryptjs");
const { randomBytes, timingSafeEqual } = require("node:crypto");
const { readUsers, addUser } = require("./utils/users");

// -- Form fields and credentials --
function textField(value) {
  return typeof value === "string" ? value : "";
}

// Registration, login and email changes compare the same normalized address.
function normalizeEmail(value) {
  return textField(value).trim().toLowerCase();
}

function validEmail(email) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

const passwordCost = 10;
// Apply identical password rules when creating an account or changing its password.
function passwordError(password, confirmation) {
  if (password.length < 8)
    return "Use at least eight characters for your password.";
  // Bcrypt silently ignores bytes beyond its input limit.
  if (bcrypt.truncates(password))
    return "Use a password of at most 72 UTF-8 bytes.";
  if (password !== confirmation) return "Passwords must match.";
  return "";
}

// Only the server's validation decides whether to create an account.
function registrationError(name, email, password, confirmation) {
  if (!name) return "Enter your name.";
  if (!validEmail(email)) return "Enter a valid email address.";
  return passwordError(password, confirmation);
}

// -- Session-backed CSRF protection --
// The form or frontend receives this token from the same session that must validate it.
function csrfToken(session) {
  if (!session.csrfToken) session.csrfToken = randomBytes(32).toString("hex");
  return session.csrfToken;
}

// Cross-site requests can carry cookies. A matching token proves the page had access to this session.
function verifyCsrf(request, response, next) {
  const expectedToken = Buffer.from(request.session.csrfToken || "");
  const submittedValue = request.get("X-CSRF-Token") || request.body?.csrfToken;
  const submittedToken = Buffer.from(textField(submittedValue));
  // The constant-time comparison requires equally sized buffers.
  const canCompare =
    expectedToken.length > 0 && expectedToken.length === submittedToken.length;
  if (!canCompare || !timingSafeEqual(expectedToken, submittedToken)) {
    if (request.originalUrl.startsWith("/api/"))
      return response
        .status(403)
        .json({ error: "Reload the page and try again." });
    return response
      .status(403)
      .send(
        "This form has expired. Go back and reload it before trying again.",
      );
  }
  next();
}

// Authentication checks both session identity and whether the account still exists.
function requireLogin(request, response, next) {
  const userId = request.session.userId;
  const account = userId && readUsers().find((user) => user.id === userId);
  // Legacy accounts and their sessions have version zero until a password change.
  if (
    account &&
    (account.sessionVersion ?? 0) === (request.session.sessionVersion ?? 0)
  ) {
    request.account = account;
    // Only the signed-in account's display name is needed by the planner template.
    response.locals.userName = account.name;
    return next();
  }
  if (request.originalUrl.startsWith("/api/"))
    return response
      .status(401)
      .json({ error: "Your session expired. Sign in again." });
  return response.redirect("/login");
}

// Repopulate only non-secret form fields after a validation error.
function renderAuthForm(request, response, page, values = {}) {
  response.render("auth", {
    page,
    name: "",
    email: "",
    error: "",
    csrfToken: csrfToken(request.session),
    ...values,
  });
}

// -- Registration, login and logout --
function createAuthRouter(cookieName, cookieOptions) {
  const router = express.Router();
  router.use(
    ["/register", "/login", "/dashboard", "/logout"],
    (request, response, next) => {
      response.set("Cache-Control", "no-store");
      next();
    },
  );

  router.get("/register", (request, response) =>
    renderAuthForm(request, response, "register"),
  );
  router.get("/login", (request, response) =>
    renderAuthForm(request, response, "login"),
  );

  router.post("/register", verifyCsrf, async (request, response) => {
    const name = textField(request.body.name).trim();
    const email = normalizeEmail(request.body.email);
    const password = textField(request.body.password);
    const confirmation = textField(request.body.confirmPassword);
    const error = registrationError(name, email, password, confirmation);

    if (error)
      return renderAuthForm(request, response.status(400), "register", {
        name,
        email,
        error,
      });
    // Store the bcrypt hash, then let the storage helper check for duplicate emails before writing.
    const passwordHash = await bcrypt.hash(password, passwordCost);
    if (!addUser({ name, email, passwordHash })) {
      return renderAuthForm(request, response.status(409), "register", {
        name,
        email,
        error: "That email is already registered.",
      });
    }
    response.redirect(303, "/login");
  });

  router.post("/login", verifyCsrf, async (request, response, next) => {
    const email = normalizeEmail(request.body.email);
    const password = textField(request.body.password);
    const user = readUsers().find((entry) => entry.email === email);

    // Missing accounts and incorrect passwords use the same response text.
    if (
      !user ||
      !password ||
      bcrypt.truncates(password) ||
      !(await bcrypt.compare(password, user.passwordHash))
    ) {
      return renderAuthForm(request, response.status(401), "login", {
        email,
        error: "Invalid email or password.",
      });
    }

    // A fresh session ID prevents reuse of the pre-login session after sign-in.
    request.session.regenerate((error) => {
      if (error) return next(error);
      request.session.userId = user.id;
      request.session.sessionVersion = user.sessionVersion ?? 0;
      request.session.save((saveError) => {
        if (saveError) return next(saveError);
        response.redirect(303, "/dashboard");
      });
    });
  });

  router.get("/dashboard", requireLogin, (request, response) => {
    response.render("dashboard", {
      userId: request.session.userId,
      csrfToken: csrfToken(request.session),
    });
  });

  router.post(
    "/logout",
    requireLogin,
    verifyCsrf,
    (request, response, next) => {
      // Expire the server session and clear the browser cookie with the original options.
      request.session.destroy((error) => {
        if (error) return next(error);
        response.clearCookie(cookieName, cookieOptions);
        response.redirect(303, "/");
      });
    },
  );

  return router;
}

module.exports = {
  createAuthRouter,
  requireLogin,
  verifyCsrf,
  textField,
  normalizeEmail,
  validEmail,
  passwordError,
  passwordCost,
};
