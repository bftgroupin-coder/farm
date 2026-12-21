"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

/**
 * TanStack Query for the owner's screens. Pages render their first view on the
 * server and hand the data over (HydrationBoundary); after that, switching
 * month, filters or period fetches small JSON from /api and is cached, so going
 * back is instant and saves can show before the server answers.
 */
function makeClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Fresh for 30 s: no refetch straight after the server handed the data over.
        staleTime: 30_000,
        // Farm data changes from this screen; a refetch on every tab switch is noise.
        refetchOnWindowFocus: false,
      },
    },
  });
}

let browserClient: QueryClient | undefined;

function getQueryClient() {
  // One client per server render (no sharing between requests); one for the browser's lifetime.
  if (typeof window === "undefined") return makeClient();
  browserClient ??= makeClient();
  return browserClient;
}

export function QueryProvider({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={getQueryClient()}>{children}</QueryClientProvider>;
}
