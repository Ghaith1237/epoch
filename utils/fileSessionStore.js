// Persist express-session's server-side records for one production process.
// Express still controls session IDs, cookies, regeneration and authentication.

//
// CONFIGURATION
// idleLifetime            - Session expires after 7 days of inactivity.
// cleanupInterval         - Runs expired session cleanup every hour.
//
// HELPER FUNCTIONS
// sessionPath()           - Validates ID and constructs session file path.
// removeIfExpired()       - Checks inactivity and deletes expired sessions.
// complete()              - Executes storage operations and handles errors.
//
// FILE SESSION STORE CLASS
// constructor()           - Creates secure directory and schedules cleanup.
// removeExpiredSessions() - Scans and deletes expired session files.
//
// CORE SESSION METHODS (called by express-session)
// get()                   - Reads session JSON and checks expiration.
// set()                   - Saves session data to private storage.
// touch()                 - Updates timestamps without rewriting session data.
// destroy()               - Deletes the session file during logout or regeneration.
//

const fs = require("node:fs");
const path = require("node:path");
const { Store } = require("express-session");
const { dataDirectory, writePrivateJson } = require("./privateStorage");

const sessionDirectory = path.join(dataDirectory, "sessions");
const sessionFilePattern = /^[A-Za-z0-9_-]{32}\.session\.json$/;
const idleLifetime = 7 * 24 * 60 * 60 * 1000;
const cleanupInterval = 60 * 60 * 1000;

function sessionPath(id) {
  const filename = id + ".session.json";
  if (!sessionFilePattern.test(filename))
    throw new Error("Invalid session identifier.");
  return path.join(sessionDirectory, filename);
}

// A touched file records recent activity without rewriting its session contents.
function removeIfExpired(filename) {
  const file = fs.lstatSync(filename);
  if (!file.isFile()) throw new Error("Invalid session file.");
  if (Date.now() - file.mtimeMs < idleLifetime) return false;
  fs.unlinkSync(filename);
  return true;
}

// A missing (expired, logged-out or never created) session is an ordinary result.
function complete(callback, operation, missingIsNormal = false) {
  let result;
  try {
    result = operation();
  } catch (error) {
    if (!missingIsNormal || error.code !== "ENOENT") {
      return callback(
        new Error("Session storage could not complete the request."),
      );
    }
  }
  callback(null, result);
}

class FileSessionStore extends Store {
  constructor() {
    super();
    fs.mkdirSync(sessionDirectory, { recursive: true, mode: 0o700 });
    if (!fs.lstatSync(sessionDirectory).isDirectory())
      throw new Error("Invalid session directory.");
    fs.chmodSync(sessionDirectory, 0o700);
    fs.accessSync(
      sessionDirectory,
      fs.constants.R_OK | fs.constants.W_OK | fs.constants.X_OK,
    );
    this.removeExpiredSessions();
    // Hourly cleanup bounds disk usage. An unref'd timer does not keep Node alive.
    setInterval(() => {
      try {
        this.removeExpiredSessions();
      } catch {
        console.error(
          "Session cleanup failed. Check access to the persistent volume.",
        );
      }
    }, cleanupInterval).unref();
  }

  removeExpiredSessions() {
    for (const filename of fs.readdirSync(sessionDirectory)) {
      if (sessionFilePattern.test(filename))
        removeIfExpired(path.join(sessionDirectory, filename));
    }
  }

  get(id, callback) {
    complete(
      callback,
      () => {
        const filename = sessionPath(id);
        if (removeIfExpired(filename)) return null;
        return JSON.parse(fs.readFileSync(filename, "utf8"));
      },
      true,
    );
  }

  set(id, session, callback) {
    complete(callback, () => writePrivateJson(sessionPath(id), session));
  }

  touch(id, session, callback) {
    complete(
      callback,
      () => {
        const filename = sessionPath(id);
        // An in-flight request cannot recreate a session removed by logout.
        if (!removeIfExpired(filename)) {
          const now = new Date();
          fs.utimesSync(filename, now, now);
        }
      },
      true,
    );
  }

  destroy(id, callback) {
    complete(callback, () => fs.unlinkSync(sessionPath(id)), true);
  }
}

module.exports = { FileSessionStore };
