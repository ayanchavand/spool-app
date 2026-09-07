import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { HashRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { App } from "./App";
import "./styles.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

// Prevent browser/WebView2 from navigating away if a file is dropped outside active dropzones
if (typeof window !== "undefined") {
  window.addEventListener(
    "dragover",
    (e) => {
      e.preventDefault();
    },
    false
  );
  window.addEventListener(
    "drop",
    (e) => {
      if (!e.defaultPrevented) {
        e.preventDefault();
      }
    },
    false
  );
}

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("The application root element is missing.");
}

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <HashRouter>
        <App />
      </HashRouter>
    </QueryClientProvider>
  </StrictMode>,
);


