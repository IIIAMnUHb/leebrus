import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { AuthProvider } from "./auth/AuthContext.jsx";
import App from "./App.jsx";
import { initInstall, registerServiceWorker } from "./lib/install.js";
import { applyTheme } from "./lib/theme.js";
import "./styles.css";

applyTheme(); // before the first render, so a forced theme does not flash
initInstall();
registerServiceWorker();

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);
