import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createHashRouter, Navigate, RouterProvider } from "react-router";
import { AppLayout } from "@/app/layout";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { installCrashReporter } from "@/lib/report";
import { AuthGate, AuthProvider } from "@/lib/auth";
import { RunnerProvider } from "@/lib/runner";
import { AuthScreen } from "@/routes/auth";
import { StoreProvider } from "@/lib/store";
import { UpdaterProvider } from "@/lib/updater";
import { ApprovalsRoute } from "@/routes/approvals";
import { CaseRoute } from "@/routes/case";
import { HomeRoute } from "@/routes/home";
import { MemoryRoute } from "@/routes/memory";
import { OnboardingRoute } from "@/routes/onboarding";
import { ConnectorsSettings } from "@/routes/settings/connectors";
import { GeneralSettings } from "@/routes/settings/general";
import { SettingsLayout } from "@/routes/settings/layout";
import { ModelsSettings } from "@/routes/settings/models";
import { PrivacySettings } from "@/routes/settings/privacy";
import { ProfileSettings } from "@/routes/settings/profile";
import { SupportSettings } from "@/routes/settings/support";
import { UsageSettings } from "@/routes/settings/usage";
import "./index.css";

const router = createHashRouter([
  { path: "welcome", element: <OnboardingRoute /> },
  {
    element: <AppLayout />,
    children: [
      { index: true, element: <HomeRoute /> },
      { path: "cases/:id", element: <CaseRoute /> },
      { path: "approvals", element: <ApprovalsRoute /> },
      { path: "memory", element: <MemoryRoute /> },
      {
        path: "settings",
        element: <SettingsLayout />,
        children: [
          { index: true, element: <Navigate to="general" replace /> },
          { path: "general", element: <GeneralSettings /> },
          { path: "profile", element: <ProfileSettings /> },
          { path: "models", element: <ModelsSettings /> },
          { path: "connectors", element: <ConnectorsSettings /> },
          { path: "browser", element: <Navigate to="/settings/connectors" replace /> },
          { path: "usage", element: <UsageSettings /> },
          { path: "privacy", element: <PrivacySettings /> },
          { path: "support", element: <SupportSettings /> },
        ],
      },
    ],
  },
]);

if ("__TAURI_INTERNALS__" in window) document.documentElement.classList.add("tauri");
installCrashReporter();

// Liquid glass: light follows the pointer across whichever glass surface it's over.
let lit: HTMLElement | null = null;
window.addEventListener(
  "pointermove",
  (e) => {
    const g = (e.target as Element | null)?.closest?.<HTMLElement>(".glass, .glass-strong") ?? null;
    if (lit && lit !== g) lit.style.setProperty("--glass-lit", "0");
    lit = g;
    if (!g) return;
    const r = g.getBoundingClientRect();
    g.style.setProperty("--mx", `${e.clientX - r.left}px`);
    g.style.setProperty("--my", `${e.clientY - r.top}px`);
    g.style.setProperty("--glass-lit", "1");
  },
  { passive: true },
);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RunnerProvider>
    <StoreProvider>
      <UpdaterProvider>
        <TooltipProvider delayDuration={400}>
          <AuthProvider>
            <AuthGate signIn={<AuthScreen />}>
              <RouterProvider router={router} />
            </AuthGate>
          </AuthProvider>
          <Toaster position="bottom-right" />
        </TooltipProvider>
      </UpdaterProvider>
    </StoreProvider>
    </RunnerProvider>
  </StrictMode>,
);
