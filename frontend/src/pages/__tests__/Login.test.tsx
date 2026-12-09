import { beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { Route, Routes, useLocation } from "react-router-dom";
import { renderWithProviders } from "../../test/test-utils";
import { LoginPage } from "../Login";
import { ACCESS_KEY, USER_KEY } from "../../services/api";

const BUYER = { id: 2, name: "Dhaka Fresh Mart", email: "buyer@farmmarket.demo", role: "buyer" as const };
const TRANSPORTER = { id: 11, name: "Transporter", email: "transporter@farmmarket.demo", role: "transporter" as const };

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="location">{loc.pathname}</div>;
}

function LoginRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/dashboard" element={<div>Dashboard page</div>} />
      <Route path="*" element={<LocationProbe />} />
    </Routes>
  );
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("fm_lang", "en");
});

describe("LoginPage redirect when signed in (v7.22)", () => {
  it("redirects a signed-in buyer to their dashboard instead of showing the form", async () => {
    localStorage.setItem(USER_KEY, JSON.stringify(BUYER));
    localStorage.setItem(ACCESS_KEY, "test-token");
    renderWithProviders(<LoginRoutes />, { route: "/login" });
    await waitFor(() => expect(screen.getByText("Dashboard page")).toBeInTheDocument());
    expect(screen.queryByText("Login")).not.toBeInTheDocument();
  });

  it("redirects a signed-in transporter to their dashboard too", async () => {
    localStorage.setItem(USER_KEY, JSON.stringify(TRANSPORTER));
    localStorage.setItem(ACCESS_KEY, "test-token");
    renderWithProviders(<LoginRoutes />, { route: "/login" });
    await waitFor(() => expect(screen.getByText("Dashboard page")).toBeInTheDocument());
  });

  it("shows the form when the user state outlives the token (session expired — no redirect loop)", async () => {
    // The token is cleared on session expiry while the in-memory user
    // state is still set: the form (with its expired banner) must show,
    // not a /login <-> /dashboard loop.
    localStorage.setItem(USER_KEY, JSON.stringify(BUYER));
    renderWithProviders(<LoginRoutes />, { route: "/login?expired=1" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Login" })).toBeInTheDocument());
    expect(screen.queryByText("Dashboard page")).not.toBeInTheDocument();
  });

  it("shows the login form to guests", async () => {
    renderWithProviders(<LoginRoutes />, { route: "/login" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Login" })).toBeInTheDocument());
    expect(screen.getByPlaceholderText("you@example.com")).toBeInTheDocument();
    expect(screen.getByText("Forgot password?")).toBeInTheDocument();
  });
});
