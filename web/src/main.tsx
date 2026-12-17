import { StrictMode, Suspense, lazy, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router";
import { Landing } from "./pages/Landing";
import { Legal } from "./pages/Legal";
import "./styles.css";

const WebApp = lazy(() => import("./pages/app/WebApp"));
const Demo = lazy(() => import("./pages/demo/Demo"));
const loading = <div className="mono" style={{ padding: 32 }}>Loading…</div>;

/** A new page starts at its top; the landing page then glides to any section it was asked for. */
function ScrollReset() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <ScrollReset />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/legal" element={<Legal />} />
        <Route path="/terms" element={<Legal />} />
        <Route path="/privacy" element={<Legal />} />
        <Route
          path="/app/*"
          element={
            <Suspense fallback={loading}>
              <WebApp />
            </Suspense>
          }
        />
        <Route
          path="/demo"
          element={
            <Suspense fallback={loading}>
              <Demo />
            </Suspense>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
