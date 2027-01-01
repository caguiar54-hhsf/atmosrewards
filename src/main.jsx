import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/funnel-sans";
import "@fontsource-variable/unbounded";
import "@fontsource-variable/antonio";
import "./atmos.css";
import App from "./App.jsx";
import { LegalPages } from "./Legal";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
    <LegalPages />
  </React.StrictMode>
);
