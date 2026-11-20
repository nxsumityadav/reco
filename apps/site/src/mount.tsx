import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Shell } from "@/components/chrome";
import "./styles.css";

export function mount(page: ReactNode) {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <Shell>{page}</Shell>
    </StrictMode>,
  );
}
