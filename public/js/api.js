// Send planner requests to Express using the browser's same-origin session cookie.
// GET reads state. POST creates or runs an action, PATCH updates, and DELETE removes.

//
// CORE HTTP HELPERS
// request()     - Sends HTTP requests with cookies, CSRF,
//                 JSON data and centralized error handling.
// requestPlan() - Adds the /plans prefix to planner requests.
//
// PLANNER API
// getActivePlan() - Retrieves the active plan.
// createPlan()    - Sends onboarding settings.
// changePlan()    - Sends plan modification requests.
// getHistory()    - Retrieves archived plan summaries.
// getPlan()       - Retrieves a specific owned plan.
//
// ACCOUNT AND LEADERBOARD API
// getLeaderboard() - Retrieves leaderboard rankings.
// getAccount()     - Retrieves account settings.
// changeAccount()  - Sends account modification requests.
//

async function request(path, method, data) {
  // The session cookie establishes identity. Write requests also send the page's CSRF token.
  const headers = {};
  if (method !== "GET")
    headers["X-CSRF-Token"] = document.body.dataset.csrfToken;
  if (data !== undefined) headers["Content-Type"] = "application/json";
  let response;
  try {
    response = await fetch("/api" + path, {
      method,
      headers,
      credentials: "same-origin",
      body: JSON.stringify(data),
    });
  } catch {
    throw new Error("Connection lost. Reload to check your saved changes.");
  }
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("Unexpected server response. Please reload.");
  }
  // A 401 uses the server's session-expired message. Callers update state after a success.
  if (!response.ok)
    throw new Error(result.error || "The request failed. Please reload.");
  return result;
}

const requestPlan = (path, method, data) =>
  request("/plans" + path, method, data);

// Responses contain confirmed server data. A missing active plan is JSON null.
export const getActivePlan = () => requestPlan("/active", "GET");
export const createPlan = (settings) => requestPlan("", "POST", settings);
export const changePlan = (id, path, method, data) =>
  requestPlan("/" + encodeURIComponent(id) + path, method, data);

// History reads use the same private session as the active planner.
export const getHistory = () => requestPlan("/history", "GET");
// A full plan read, including export, still goes through the server ownership check.
export const getPlan = (id) => requestPlan("/" + encodeURIComponent(id), "GET");
export const getLeaderboard = () => request("/leaderboard", "GET");

// Account requests share the same session and CSRF handling.
export const getAccount = () => request("/account", "GET");
export const changeAccount = (path, method, data) =>
  request("/account" + path, method, data);
