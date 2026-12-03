// Backend entry point. Configure Express, secure request handling and storage before listening.

//
// Imports & environment  - Loads modules and .env configuration.
// Startup validation     - Validates port, host environment and secret.
// Trusted proxy          - Configures HTTPS proxy support in production.
// Storage initialization - Prepares users, plans and session storage.
// View configuration     - Configures EJS templates.
// CSP middleware         - Restricts browser resource loading.
// Static middleware      - Serves public frontend files.
// Form middleware        - Parses URL-encoded form data.
// Session middleware     - Configures cookies and session storage.
// Route registration     - Mounts auth, plans, leaderboard and account routers.
// Global error handler   - Handles request errors.
// app.listen()           - Starts the HTTP server.
//

const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const express = require("express");
const session = require("express-session");
const { createAuthRouter } = require("./auth");
const planRoutes = require("./routes/plans");
const leaderboardRoutes = require("./routes/leaderboard");
const { createAccountRouter } = require("./routes/account");
const { initializePlans } = require("./utils/plans");
const { initializeUsers } = require("./utils/users");
const { recoverAccountDeletion } = require("./utils/accountDeletion");
const { initializeDataDirectory } = require("./utils/privateStorage");
const { FileSessionStore } = require("./utils/fileSessionStore");

// -- Environment and startup --
const app = express();
// The host assigns the port. Local development uses port 3000 on loopback.
const port = Number(process.env.PORT ?? 3000);
// NODE_ENV selects production storage and HTTPS cookies. The cloud proxy needs a network-facing listener.
const production = process.env.NODE_ENV === "production";
const host = process.env.HOST || (production ? "0.0.0.0" : "127.0.0.1");
const sessionSecret = process.env.SESSION_SECRET;

if (process.env.RAILWAY_SERVICE_ID && !production) {
  throw new Error("Set NODE_ENV=production on Railway.");
}
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}
if (
  production &&
  (!/^[0-9a-f]{64}$/i.test(sessionSecret || "") ||
    new Set(sessionSecret.toLowerCase().match(/../g)).size < 16)
) {
  throw new Error(
    "Set SESSION_SECRET to a separate random 32-byte hex secret in production.",
  );
}
if (!sessionSecret || sessionSecret === "replace-with-a-random-secret") {
  throw new Error("Set SESSION_SECRET to a random value in .env.");
}
if (production && process.env.TRUST_PROXY !== "1") {
  throw new Error(
    "Set TRUST_PROXY=1 only when production runs behind one trusted HTTPS proxy.",
  );
}
// Railway terminates HTTPS and tells Express the original scheme. Trust only the immediate proxy.
if (production) app.set("trust proxy", 1);

// Prepare private storage and recover any interrupted deletion before serving requests.
initializeDataDirectory(production);
let sessionStore;
try {
  initializeUsers();
  initializePlans();
  recoverAccountDeletion();
  if (production) sessionStore = new FileSessionStore();
} catch (error) {
  // Filesystem and parsing errors can contain private details. Keep startup diagnostics bounded.
  const code = ["EACCES", "EPERM", "EROFS", "ENOSPC"].includes(error.code)
    ? " (" + error.code + ")"
    : "";
  throw new Error(
    "Could not initialize private accounts, plans or sessions" +
      code +
      ". Check DATA_DIR.",
  );
}

// -- Views, public assets and sessions --
app.disable("x-powered-by");
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
// Restrict where page resources can come from. Templates use local scripts and hosted fonts.
app.use((request, response, next) => {
  response.set(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; "),
  );
  next();
});
// Only public assets are served here. The JSON accounts and plans live outside this directory.
app.use("/public", express.static(path.join(__dirname, "public")));
// HTML forms use URL encoding. The API routers handle JSON with their own size limits.
app.use(express.urlencoded({ extended: false, limit: "8kb" }));

const cookieName = "aura.sid";
// Scripts cannot read the cookie. SameSite limits cross-site sends, and production requires HTTPS.
const cookieOptions = { httpOnly: true, sameSite: "lax", secure: production };
// The cookie contains an ID. Production sessions live on the volume so a restart can resume them.
// Development leaves store undefined to use the default in-memory store.
app.use(
  session({
    name: cookieName,
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    store: sessionStore,
    cookie: cookieOptions,
  }),
);

// -- Public pages, authenticated routes and error handling --
app.get("/", (request, response) => response.render("landing"));
app.use(createAuthRouter(cookieName, cookieOptions));

// These routers add authentication and CSRF checks before reaching their write handlers.
app.use("/api/plans", planRoutes);
app.use("/api/leaderboard", leaderboardRoutes);
app.use("/api/account", createAccountRouter(cookieName, cookieOptions));
// Register the error handler last so earlier middleware and routes can pass errors to it.
app.use((error, request, response, next) => {
  if (response.headersSent) return next(error);
  if (error.status >= 400 && error.status < 500) {
    return response.status(error.status).send("Invalid request.");
  }
  console.error("Aura request failed:", error.message);
  response
    .status(500)
    .send("Epoch could not complete your request. Please try again.");
});

app.listen(port, host, () => {
  console.log(`Epoch is running on http://${host}:${port}`);
});
