import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App";
import "./index.css";
import { ScreenGate } from "./ui/ScreenGate";
import { applyTokens } from "./ui/tokens";

applyTokens(false);

const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } },
});

const root = document.getElementById("root");
if (!root) throw new Error("#root bulunamadı");

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ScreenGate>
        <App />
      </ScreenGate>
    </QueryClientProvider>
  </StrictMode>,
);
