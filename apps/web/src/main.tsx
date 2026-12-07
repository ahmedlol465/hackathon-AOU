import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { detectLanguage, setLanguage } from "./shared/i18n";
import "@fontsource-variable/inter";
import "./shared/styles/index.css";

// Arabic browsers start in Arabic; the Settings screen can switch either way.
setLanguage(detectLanguage());

createRoot(document.getElementById("root")!).render(<React.StrictMode><App /></React.StrictMode>);
