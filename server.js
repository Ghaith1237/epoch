// Server configuration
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

const app = express();
const port = process.env.PORT || 3000;
const host = process.env.HOST || "127.0.0.1";
const production = process.env.NODE_ENV === "production";
const sessionSecret = process.env.SESSION_SECRET;

if (!sessionSecret || sessionSecret === "replace-with-a-random-secret") {
  throw new Error("Set SESSION_SECRET to a random value in .env.");
}
if (production && process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);
initializeUsers();
initializePlans();
recoverAccountDeletion();

// Views, public assets and sessions
app.disable("x-powered-by");
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use((request, response, next) => {
  response.set("Content-Security-Policy", [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; "));
  next();
});
app.use("/public", express.static(path.join(__dirname, "public")));
app.use(express.urlencoded({ extended: false, limit: "8kb" }));

const cookieName = "aura.sid";
const cookieOptions = { httpOnly: true, sameSite: "lax", secure: production };
app.use(session({
  name: cookieName,
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: cookieOptions,
}));

// Public and authenticated pages
app.get("/", (request, response) => response.render("landing"));
app.use(createAuthRouter(cookieName, cookieOptions));

app.use("/api/plans", planRoutes);
app.use("/api/leaderboard", leaderboardRoutes);
app.use("/api/account", createAccountRouter(cookieName, cookieOptions));
app.use((error, request, response, next) => {
  if (response.headersSent) return next(error);
  if (error.status >= 400 && error.status < 500) {
    return response.status(error.status).send("Invalid request.");
  }
  console.error("Aura request failed:", error.message);
  response.status(500).send("Epoch could not complete your request. Please try again.");
});

app.listen(port, host, () => {
  console.log(`Epoch is running on http://${host}:${port}`);
});
