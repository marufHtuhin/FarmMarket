import { QueryClient } from "@tanstack/react-query";

/** The app's single QueryClient, shared by main.tsx (provider) and
 *  AuthContext (cache clearing). It lives here — not in main.tsx — so
 *  AuthContext can import it without a main.tsx <-> AuthContext cycle. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

/** Drop every cached query. ND-1 (SQA, 4 Dec): query keys like ["orders"]
 *  are shared across roles, so after a role switch the new role's first
 *  paint rendered the PREVIOUS role's rows until the background refetch
 *  landed (transporter Orders briefly showed the buyer's #5 and #2, then
 *  settled to only #9). Clearing on login and logout means a first paint
 *  can never show another user's data — it shows the spinner instead. */
export function clearCachedUserData(): void {
  queryClient.clear();
}
