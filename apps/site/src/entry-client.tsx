import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { App } from "./app";
import "./styles.css";

const root = document.getElementById("root")!;
const app = (
  <StrictMode>
    <App path={location.pathname} />
  </StrictMode>
);

// Prerendered pages hydrate; the dev server serves an empty shell and renders.
if (root.firstElementChild) hydrateRoot(root, app);
else createRoot(root).render(app);
