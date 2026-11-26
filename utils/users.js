// Private account storage
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const dataDirectory = path.join(__dirname, "..", "data");
const usersFile = path.join(dataDirectory, "users.json");

// Create the private directory on first run and surface malformed existing files at startup.
function initializeUsers() {
  fs.mkdirSync(dataDirectory, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(usersFile)) writeUsers([]);
  readUsers();
}

// Read a fresh snapshot before authorization or a synchronous read-modify-write.
function readUsers() {
  const users = JSON.parse(fs.readFileSync(usersFile, "utf8"));
  if (!Array.isArray(users)) throw new Error("Expected an array in users.json.");
  return users;
}

// Write beside the destination and rename atomically so readers see a complete file.
function writeUsers(users) {
  const temporaryFile = path.join(dataDirectory, `users-${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temporaryFile, JSON.stringify(users, null, 2) + "\n", {
      encoding: "utf8",
      flag: "wx",
      mode: 0o600,
    });
    // Only replace the previous account file after the entire new file is written.
    fs.renameSync(temporaryFile, usersFile);
  } finally {
    fs.rmSync(temporaryFile, { force: true });
  }
}

// Keep the duplicate check and write synchronous so requests in this process
// cannot interleave between reading and replacing the file.
function addUser({ name, email, passwordHash }) {
  const users = readUsers();
  if (users.some((user) => user.email === email)) return false;
  users.push({ id: randomUUID(), name, email, passwordHash });
  writeUsers(users);
  return true;
}

module.exports = { initializeUsers, readUsers, writeUsers, addUser };
