// Resolve the private data directory and safely replace JSON files on its volume.

//
// CONFIGURATION
// publicDirectory     - Absolute path to publicly served files.
// configuredDirectory - Storage path provided through DATA_DIR.
// dataDirectory       - Actual private storage location.
//
// CORE FUNCTIONS
// isPublicPath()            - Checks if a path is inside public/.
// initializeDataDirectory() - Validates storage location, volume and permissions.
// writePrivateJson()        - Safely saves JSON using atomic file replacement.
//

const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const publicDirectory = path.resolve(__dirname, "../public");
const configuredDirectory = process.env.DATA_DIR;
const dataDirectory = path.resolve(
  configuredDirectory || path.join(__dirname, "../data"),
);

function isPublicPath(directory) {
  return (
    directory === publicDirectory ||
    directory.startsWith(publicDirectory + path.sep)
  );
}

function initializeDataDirectory(production) {
  // Railway deploy files are replaceable. The mounted volume survives redeployment.
  if (
    production &&
    (!configuredDirectory || !path.isAbsolute(configuredDirectory))
  ) {
    throw new Error(
      "Set DATA_DIR to an absolute persistent volume path in production.",
    );
  }
  if (production && process.env.RAILWAY_SERVICE_ID) {
    const mount = process.env.RAILWAY_VOLUME_MOUNT_PATH;
    if (!mount || path.resolve(mount) !== dataDirectory) {
      throw new Error(
        "Attach a Railway volume and set DATA_DIR to its mount path.",
      );
    }
  }
  if (isPublicPath(dataDirectory))
    throw new Error("DATA_DIR must be outside the public directory.");

  let realDirectory;
  try {
    // In production require the directory to exist so a missing mount cannot be replaced by a local folder.
    if (!production)
      fs.mkdirSync(dataDirectory, { recursive: true, mode: 0o700 });
    realDirectory = fs.realpathSync(dataDirectory);
  } catch {
    throw new Error(
      "DATA_DIR is unavailable. Check the directory and volume mount.",
    );
  }
  if (isPublicPath(realDirectory))
    throw new Error("DATA_DIR must resolve outside the public directory.");
  try {
    const probe = fs.mkdtempSync(
      path.join(dataDirectory, ".epoch-write-check-"),
    );
    fs.rmdirSync(probe);
  } catch {
    throw new Error("DATA_DIR must be a writable directory.");
  }
}

// Replace the destination only after writing a complete, owner-only temporary file beside it.
function writePrivateJson(destination, data) {
  const temporary = destination + "." + randomUUID() + ".tmp";
  try {
    fs.writeFileSync(temporary, JSON.stringify(data) + "\n", {
      flag: "wx",
      mode: 0o600,
    });
    fs.renameSync(temporary, destination);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

module.exports = { dataDirectory, initializeDataDirectory, writePrivateJson };
