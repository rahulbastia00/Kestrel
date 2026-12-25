import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChangeEmailForm } from "@/components/app/change-email-form";
import { LoginForm } from "@/components/auth/login-form";
import { SignupForm } from "@/components/auth/signup-form";
import { VerifyEmailForm } from "@/components/auth/verify-email-form";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
}));

describe("LoginForm", () => {
  afterEach(() => cleanup());

  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("shows the backend error and stays on the form after a rejected login", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ detail: "Invalid email or password." }),
    }));

    render(<LoginForm />);
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "member@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse battery staple" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid email or password.");
    expect(push).not.toHaveBeenCalled();
  });

  it("navigates only after the API accepts the credentials", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ authenticated: true, expires_in: 1800 }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<LoginForm />);
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "member@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse battery staple" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/workspace"));
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/login", expect.objectContaining({ method: "POST" }));
  });

  it("moves to email verification after the backend accepts signup", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 202,
      json: async () => ({ detail: "If the address can be registered, a verification email will be sent." }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<SignupForm />);
    fireEvent.change(screen.getByLabelText("Work email"), { target: { value: "new@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse battery" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/verify-email"));
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/signup", expect.objectContaining({ method: "POST" }));
  });

  it("keeps an invalid OTP visible and reports the backend response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ detail: "Invalid or expired verification code." }),
    }));

    render(<VerifyEmailForm initialEmail="new@example.com" />);
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "new@example.com" } });
    fireEvent.change(screen.getByLabelText("Verification code"), { target: { value: "000000" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify email" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid or expired verification code.");
    expect(push).not.toHaveBeenCalled();
  });

  it("shows a recoverable message when the API cannot be reached", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    render(<LoginForm />);
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "member@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse battery staple" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't reach Kestrel.");
    expect(push).not.toHaveBeenCalled();
  });

  it("sends invitation fields from an invite signup and advances to verification", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 202,
      json: async () => ({ detail: "Accepted." }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <SignupForm
        invitation={{
          invitationId: "11111111-1111-4111-8111-111111111111",
          organizationId: "22222222-2222-4222-8222-222222222222",
          inviteToken: "invite-secret",
        }}
      />,
    );
    fireEvent.change(screen.getByLabelText("Work email"), { target: { value: "invitee@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse battery" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue invitation" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/verify-email"));
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body).toMatchObject({
      invitation_id: "11111111-1111-4111-8111-111111111111",
      organization_id: "22222222-2222-4222-8222-222222222222",
      invite_token: "invite-secret",
    });
  });

  it("enforces the resend cooldown and displays remaining attempts", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 202,
      json: async () => ({ detail: "If the address is awaiting verification, a new code will be sent.", cooldown_seconds: 30, resends_remaining: 2 }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <VerifyEmailForm
        initialEmail="new@example.com"
        initialCooldown={0}
        initialResendsRemaining={3}
      />,
    );
    const resend = screen.getByRole("button", { name: "Resend code" });
    expect(screen.getByText(/3 resends remaining/)).toBeInTheDocument();
    fireEvent.click(resend);

    expect(await screen.findByText("A new six-digit code is on its way.")).toBeInTheDocument();
    expect(screen.getByText(/2 resends remaining/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Resend code in 30s/ })).toBeDisabled();
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body).toEqual({ email: "new@example.com" });
  });

  it("shows the resend limit reached state after the final resend", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({
        detail: "You have reached the limit for verification code resends. Start signup again to request a new code.",
        code: "resend_limit_reached",
        resends_remaining: 0,
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <VerifyEmailForm
        initialEmail="new@example.com"
        initialCooldown={0}
        initialResendsRemaining={1}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Resend code" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("reached the limit");
    expect(screen.getByRole("button", { name: "Resend limit reached" })).toBeDisabled();
    expect(screen.getByText(/No resends remaining/)).toBeInTheDocument();
  });

  it("returns to a safe internal next path after login and preserves invitation signup", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ authenticated: true, expires_in: 1800 }),
    }));
    const nextPath =
      "/invite?invitation_id=11111111-1111-4111-8111-111111111111&organization_id=22222222-2222-4222-8222-222222222222&token=abc";

    render(<LoginForm nextPath={nextPath} />);
    expect(screen.getByRole("link", { name: "Create an account" })).toHaveAttribute(
      "href",
      "/signup?invitation_id=11111111-1111-4111-8111-111111111111&organization_id=22222222-2222-4222-8222-222222222222&token=abc",
    );
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "invitee@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse battery staple" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith(nextPath));
  });

  it("toggles password visibility on login and signup", () => {
    render(<LoginForm />);
    const loginPassword = screen.getByLabelText("Password");
    expect(loginPassword).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(loginPassword).toHaveAttribute("type", "text");
    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(loginPassword).toHaveAttribute("type", "password");

    cleanup();
    render(<SignupForm />);
    const signupPassword = screen.getByLabelText("Password");
    expect(signupPassword).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(signupPassword).toHaveAttribute("type", "text");
  });

  it("requests and confirms an email change code in two steps", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 202,
        json: async () => ({ detail: "If the address is available, a verification code will be sent." }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          detail: "Email updated. Sign in again with your new address.",
          email: "new@example.com",
          session_invalidated: true,
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    render(<ChangeEmailForm currentEmail="old@example.com" />);
    fireEvent.change(screen.getByLabelText("New email address"), {
      target: { value: "New@Example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send verification code" }));

    expect(await screen.findByText(/We sent a six-digit code to new@example.com/)).toBeInTheDocument();
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      new_email: "new@example.com",
    });
    fireEvent.change(screen.getByLabelText("Verification code"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm new email" }));

    expect(await screen.findByRole("heading", { name: "Email updated" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in with new email" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/auth/change-email-verify");
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toEqual({ code: "123456" });
  });

  it("ignores unsafe next paths after login", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ authenticated: true, expires_in: 1800 }),
    }));

    render(<LoginForm nextPath="//evil.example/steal" />);
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "member@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse battery staple" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/workspace"));
    expect(screen.getByRole("link", { name: "Create an account" })).toHaveAttribute("href", "/signup");
  });
});
