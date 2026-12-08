import React from "react";
import { describe, it, expect, beforeEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LandingPage } from "@/pages/LandingPage";
import { LoginPage } from "@/pages/LoginPage";
import { RegisterPage } from "@/pages/RegisterPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { useAppStore } from "@/store/useAppStore";

function renderWithProviders(ui: React.ReactElement, initialPath = "/") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
        {ui}
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("RepoPilot AI Frontend Core Pages", () => {
  beforeEach(() => {
    useAppStore.getState().clearAuth();
  });

  it("renders landing page tagline and analyze input", () => {
    renderWithProviders(<></>, "/");
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /Understand Any Codebase\./i,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText(/https:\/\/github\.com\/owner\/repository/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Analyze Repository/i }),
    ).toBeInTheDocument();
  });

  it("renders login page form controls", () => {
    renderWithProviders(<></>, "/login");
    expect(screen.getByText(/Sign in to your workspace/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Sign In/i }),
    ).toBeInTheDocument();
  });

  it("renders registration page form controls", () => {
    renderWithProviders(<></>, "/register");
    expect(screen.getByText(/Create your account/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Create Account/i }),
    ).toBeInTheDocument();
  });

  it("renders 404 page on unknown routes", () => {
    renderWithProviders(<></>, "/nonexistent-route-xyz");
    expect(screen.getByText("404")).toBeInTheDocument();
    expect(screen.getByText(/Page Not Found/i)).toBeInTheDocument();
  });
});
