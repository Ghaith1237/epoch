import { createOffice } from "./office.js";

// Public pages use the same office without planner goals.
createOffice(document.getElementById("arena"), () => null);
