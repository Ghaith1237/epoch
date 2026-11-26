// Frontend entry point for public pages. Start the shared office backdrop.
import { createOffice } from "./office.js";

// Public pages use the same office without planner goals.
createOffice(document.getElementById("arena"), () => null);
