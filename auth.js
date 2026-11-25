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

function registrationError(name, email, password, confirmation) {
  if (!name) return "Enter your name.";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return "Enter a valid email address.";
  }
  if (password.length < 8) return "Use at least eight characters for your password.";
  // Bcrypt silently ignores bytes beyond its input limit.
  if (bcrypt.truncates(password)) return "Use a password of at most 72 UTF-8 bytes.";
  if (password !== confirmation) return "Passwords must match.";
  return "";
}

// Session-backed CSRF protection for all authentication forms
function csrfToken(session) {
  if (!session.csrfToken) session.csrfToken = randomBytes(32).toString("hex");
  return session.csrfToken;
}

function verifyCsrf(req, res, next) {
  const expected = Buffer.from(req.session.csrfToken || "");
  const received = Buffer.from(textField(req.body?.csrfToken));
  if (!expected.length || expected.length !== received.length ||
      !timingSafeEqual(expected, received)) {
    return res.status(403).send("This form has expired. Go back and reload it before trying again.");
  }
  next();
}

// Account lookup also invalidates dashboard access if the stored account is gone.
function requireLogin(req, res, next) {
  const userId = req.session.userId;
  if (!userId || !readUsers().some((user) => user.id === userId)) {
    return res.redirect("/login");
  }
  next();
}

function renderAuthForm(req, res, page, values = {}) {
  res.render("auth", {
    page,
    name: "",
    email: "",
    error: "",
    csrfToken: csrfToken(req.session),
    ...values,
  });
}

// Registration, login and logout
function createAuthRouter(cookieName, cookieOptions) {
  const router = express.Router();
  router.use(["/register", "/login", "/dashboard", "/logout"], (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  router.get("/register", (req, res) => renderAuthForm(req, res, "register"));
  router.get("/login", (req, res) => renderAuthForm(req, res, "login"));

  router.post("/register", verifyCsrf, async (req, res) => {
    const name = textField(req.body.name).trim();
    const email = normalizeEmail(req.body.email);
    const password = textField(req.body.password);
    const confirmation = textField(req.body.confirmPassword);
    const error = registrationError(name, email, password, confirmation);

    if (error) return renderAuthForm(req, res.status(400), "register", { name, email, error });
    const passwordHash = await bcrypt.hash(password, 10);
    if (!addUser({ name, email, passwordHash })) {
      return renderAuthForm(req, res.status(409), "register", {
        name, email, error: "That email is already registered.",
      });
    }
    res.redirect(303, "/login");
  });

  router.post("/login", verifyCsrf, async (req, res, next) => {
    const email = normalizeEmail(req.body.email);
    const password = textField(req.body.password);
    const user = readUsers().find((entry) => entry.email === email);

    if (!user || !password || bcrypt.truncates(password) ||
        !(await bcrypt.compare(password, user.passwordHash))) {
      return renderAuthForm(req, res.status(401), "login", {
        email, error: "Invalid email or password.",
      });
    }

    // A fresh session ID prevents reuse of the pre-login session after sign-in.
    req.session.regenerate((error) => {
      if (error) return next(error);
      req.session.userId = user.id;
      req.session.save((saveError) => {
        if (saveError) return next(saveError);
        res.redirect(303, "/dashboard");
      });
    });
  });

  router.get("/dashboard", requireLogin, (req, res) => {
    res.render("dashboard", {
      userId: req.session.userId,
      csrfToken: csrfToken(req.session),
    });
  });

  router.post("/logout", requireLogin, verifyCsrf, (req, res, next) => {
    req.session.destroy((error) => {
      if (error) return next(error);
      res.clearCookie(cookieName, cookieOptions);
      res.redirect(303, "/");
    });
  });

  return router;
}

module.exports = { createAuthRouter };
