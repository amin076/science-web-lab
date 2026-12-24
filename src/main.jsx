import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";

import "./index.css";
import App from "./App.jsx";
import ThemeModeProvider from "@/context/ThemeContext";
import { HelmetProvider } from "react-helmet-async";
import { isPrivateLab } from "./platform/lab/private.js";
import { initAnalytics } from "./services/analytics";
import { initClarity } from "./services/clarity";

if (!isPrivateLab()) {
  initAnalytics();
  initClarity();
}

if (!isPrivateLab()) registerSW({
  immediate: true,
});

createRoot(document.getElementById("root")).render(
  <ThemeModeProvider>
    <HelmetProvider>
      <App />
    </HelmetProvider>
  </ThemeModeProvider>,
);


