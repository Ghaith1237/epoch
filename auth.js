// Account routes, session checks and shared CSRF protection.
const express = require("express");
const bcrypt = require("bcryptjs");
const { randomBytes, timingSafeEqual } = require("node:crypto");
const { readUsers, addUser } = require("./utils/users");

// Form fields and validation
function textField(value) {
  return typeof value === "string" ? value : "";
}

function normalizeEmail(value) {
  return textField(value).trim().toLowerCase();
}

function validEmail(email) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

const passwordCost = 10;
function passwordError(password, confirmation) {
  if (password.length < 8) return "Use at least eight characters for your password.";
  // Bcrypt silently ignores bytes beyond its input limit.
  if (bcrypt.truncates(password)) return "Use a password of at most 72 UTF-8 bytes.";
  if (password !== confirmation) return "Passwords must match.";
  return "";
}

function registrationError(name, email, password, confirmation) {
  if (!name) return "Enter your name.";
  if (!validEmail(email)) return "Enter a valid email address.";
  return passwordError(password, confirmation);
}

// Session-backed CSRF protection for all authentication forms
function csrfToken(session) {
  if (!session.csrfToken) session.csrfToken = randomBytes(32).toString("hex");
  return session.csrfToken;
}

function verifyCsrf(request, response, next) {
  const expected = Buffer.from(request.session.csrfToken || "");
  const received = Buffer.from(textField(request.get("X-CSRF-Token") || request.body?.csrfToken));
  if (!expected.length || expected.length !== received.length ||
      !timingSafeEqual(expected, received)) {
    if (request.originalUrl.startsWith("/api/")) return response.status(403).json({ error: "Reload the page and try again." });
    return response.status(403).send("This form has expired. Go back and reload it before trying again.");
  }
  next();
}

// Account lookup also invalidates dashboard access if the stored account is gone.
function requireLogin(request, response, next) {
  const userId = request.session.userId;
  const account = userId && readUsers().find((user) => user.id === userId);
  // Legacy accounts and their sessions have version zero until a password change.
  if (account && (account.sessionVersion ?? 0) === (request.session.sessionVersion ?? 0)) {
    request.account = account;
    // Only the signed-in account's display name is needed by the planner template.
    response.locals.userName = account.name;
    return next();
  }
  if (request.originalUrl.startsWith("/api/"))
    return response.status(401).json({ error: "Your session expired. Sign in again." });
  return response.redirect("/login");
}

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

// Registration, login and logout
function createAuthRouter(cookieName, cookieOptions) {
  const router = express.Router();
  router.use(["/register", "/login", "/dashboard", "/logout"], (request, response, next) => {
    response.set("Cache-Control", "no-store");
    next();
  });

  router.get("/register", (request, response) => renderAuthForm(request, response, "register"));
  router.get("/login", (request, response) => renderAuthForm(request, response, "login"));

  router.post("/register", verifyCsrf, async (request, response) => {
    const name = textField(request.body.name).trim();
    const email = normalizeEmail(request.body.email);
    const password = textField(request.body.password);
    const confirmation = textField(request.body.confirmPassword);
    const error = registrationError(name, email, password, confirmation);

    if (error) return renderAuthForm(request, response.status(400), "register", { name, email, error });
    const passwordHash = await bcrypt.hash(password, passwordCost);
    if (!addUser({ name, email, passwordHash })) {
      return renderAuthForm(request, response.status(409), "register", {
        name, email, error: "That email is already registered.",
      });
    }
    response.redirect(303, "/login");
  });

  router.post("/login", verifyCsrf, async (request, response, next) => {
    const email = normalizeEmail(request.body.email);
    const password = textField(request.body.password);
    const user = readUsers().find((entry) => entry.email === email);

    if (!user || !password || bcrypt.truncates(password) ||
        !(await bcrypt.compare(password, user.passwordHash))) {
      return renderAuthForm(request, response.status(401), "login", {
        email, error: "Invalid email or password.",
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

  router.post("/logout", requireLogin, verifyCsrf, (request, response, next) => {
    request.session.destroy((error) => {
      if (error) return next(error);
      response.clearCookie(cookieName, cookieOptions);
      response.redirect(303, "/");
    });
  });

  return router;
}

module.exports = {
  createAuthRouter, requireLogin, verifyCsrf, textField, normalizeEmail,
  validEmail, passwordError, passwordCost,
};
