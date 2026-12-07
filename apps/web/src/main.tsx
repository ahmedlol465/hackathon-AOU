import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import "@fontsource-variable/inter";
import "./shared/styles/index.css";
import "./shared/styles/ai-content.css";
import "./shared/styles/i18n.css";
import { initializeLocale } from "./shared/i18n";

initializeLocale();
createRoot(document.getElementById("root")!).render(<React.StrictMode><App /></React.StrictMode>);
