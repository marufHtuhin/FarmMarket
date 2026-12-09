import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { registerSW } from "virtual:pwa-register";
import "leaflet/dist/leaflet.css";
// Self-hosted fonts (audit v6 P2-13): no Google Fonts CDN dependency, no
// FOUT on slow/blocked networks. Weights mirror the old Google Fonts link
// (Sora 400/600/700/800, Hind Siliguri 400/500/600/700, Inter
// 400/500/600/700); Tailwind's fontFamily names already match these.
import "@fontsource/sora/400.css";
import "@fontsource/sora/600.css";
import "@fontsource/sora/700.css";
import "@fontsource/sora/800.css";
import "@fontsource/hind-siliguri/400.css";
import "@fontsource/hind-siliguri/500.css";
import "@fontsource/hind-siliguri/600.css";
import "@fontsource/hind-siliguri/700.css";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "./index.css";
import App from "./App";
import { LanguageProvider } from "./i18n/LanguageContext";
import { ThemeProvider } from "./contexts/ThemeContext";
import { AuthProvider } from "./contexts/AuthContext";
import { ToastProvider } from "./contexts/ToastContext";
import { CartProvider } from "./contexts/CartContext";
import { CartDrawer } from "./components/cart/CartDrawer";
import { AssistantFloat } from "./components/assistant/AssistantFloat";
import { queryClient } from "./services/queryClient";

// Defect 4 (SQA, 5 Dec): the first session after a deploy showed stale
// build symptoms (English districts, old headers, nested link>button)
// that vanished after re-login — the new service worker was waiting
// while the old one still served the page. autoUpdate + no index.html
// precache (v7.17) stop the OLD page being served, but a waiting worker
// still needed a manual reload to take over; onNeedRefresh reloads as
// soon as the new worker is ready, so the first load after a deploy is
// the new build.
registerSW({
  immediate: true,
  onNeedRefresh() {
    window.location.reload();
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <ThemeProvider>
          <AuthProvider>
            <ToastProvider>
              <BrowserRouter>
                <CartProvider>
                  <App />
                  <CartDrawer />
                  <AssistantFloat />
                </CartProvider>
              </BrowserRouter>
            </ToastProvider>
          </AuthProvider>
        </ThemeProvider>
      </LanguageProvider>
    </QueryClientProvider>
  </StrictMode>
);
