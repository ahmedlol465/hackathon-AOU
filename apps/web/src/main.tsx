import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { detectLanguage, setLanguage } from "./shared/i18n";
import "@fontsource-variable/inter";
import "@fontsource-variable/fraunces";
import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import "./shared/styles/index.css";
import "./shared/styles/ai-content.css";
import "./shared/styles/studio.css";
import "./shared/styles/library.css";
import "./shared/styles/i18n.css";
import "./shared/styles/interview.css";
import "./shared/styles/workspace-creation.css";
import "./shared/styles/publishing.css";

// Arabic browsers start in Arabic; the Settings screen can switch either way.
setLanguage(detectLanguage());

createRoot(document.getElementById("root")!).render(<React.StrictMode><App /></React.StrictMode>);
