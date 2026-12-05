"use client";

import "./login.css";
import { useState, useEffect } from "react";
import Image from "next/image";
import { Eye, EyeOff, Lock, User, ArrowRight } from "lucide-react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

interface LoginCredentials {
  username: string;
  password: string;
  rememberMe: boolean;
}

interface LoginResponse {
  token: string;
  redirectTo?: string;
  user: { id: string; name: string; role: string };
}

const BG_IMAGES = [
  "/login-bg-1.jpg",
  "/login-bg-2.jpg",
  "/login-bg-3.jpg"
];

export default function LoginPage() {
  const [animPhase, setAnimPhase] = useState<"intro" | "reveal">("intro");
  const [currentBgIndex, setCurrentBgIndex] = useState(0);

  const [form, setForm] = useState<LoginCredentials>({
    username: "",
    password: "",
    rememberMe: true,
  });
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");
  const [focusedField, setFocusedField] = useState<"username" | "password" | null>(null);

  // Keep the branded intro visible briefly without making login wait through
  // the old long animation, and respect reduced-motion preferences.
  useEffect(() => {
    const introDuration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 320;
    const introTimer = window.setTimeout(() => setAnimPhase("reveal"), introDuration);
    return () => window.clearTimeout(introTimer);
  }, []);

  // Background image slideshow rotation every 5 seconds
  useEffect(() => {
    if (animPhase !== "reveal") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const bgTimer = setInterval(() => {
      setCurrentBgIndex((prev) => (prev + 1) % BG_IMAGES.length);
    }, 5000);
    return () => clearInterval(bgTimer);
  }, [animPhase]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = e.target;
    setForm((p) => ({ ...p, [name]: type === "checkbox" ? checked : value }));
    if (error) setError("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.username.trim()) {
      setError("Please enter your username or email.");
      return;
    }
    if (!form.password.trim()) {
      setError("Please enter your password.");
      return;
    }
    setLoading(true);
    setError("");

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: form.username,
          password: form.password,
        }),
        signal: controller.signal,
      });
      const responseText = await response.text();
      let payload: {
        success?: boolean;
        data?: LoginResponse;
        error?: string;
      };
      try {
        payload = JSON.parse(responseText);
      } catch {
        throw new Error("The sign-in service returned an invalid response. Please try again.");
      }

      if (!response.ok || !payload.success || !payload.data) {
        throw new Error(payload.error || "Invalid username or password. Please verify your credentials.");
      }

      const res = payload.data;
      // Keep the active tab isolated even when another account is open in a
      // different tab. Tokens stay in sessionStorage so they cannot be shared
      // through the browser's origin-wide localStorage or cookie jar.
      sessionStorage.setItem("asr_token", res.token);
      sessionStorage.setItem("asr_user", JSON.stringify(res.user));
      localStorage.removeItem("asr_token");
      localStorage.removeItem("asr_user");

      setSuccess(true);
      const requestedPath = new URLSearchParams(window.location.search).get("next");
      const target = res.redirectTo === "/partner"
        ? "/partner"
        : requestedPath && requestedPath.startsWith("/") && !requestedPath.startsWith("//")
          ? requestedPath
          : res.redirectTo || "/dashboard";
      // Reload the protected shell after the tab token is stored so the auth
      // bootstrap always starts with the correct account context.
      window.location.replace(target);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setError("The sign-in service took too long to respond. Please try again.");
      } else if (err instanceof TypeError && err.message.toLowerCase().includes("fetch")) {
        setError("Unable to reach the sign-in service. Check the connection and try again.");
      } else {
        setError(err instanceof Error ? err.message : "Authentication failed.");
      }
      setLoading(false);
    } finally {
      window.clearTimeout(timeout);
    }
  };

  return (
    <div className={`asr-login-root asr-phase-${animPhase}`}>
      {/* ── Step 1: Smooth Logo Intro Animation (Coming and Going, Crisp & Blur-Free) ── */}
      {animPhase === "intro" && (
        <div className="asr-intro-screen">
          <div className="asr-intro-badge">
            <Image
              src="/groups-finalized.png"
              alt="ASR GROUP Logo"
              width={160}
              height={160}
              className="asr-intro-logo-img"
              priority
              unoptimized
            />
          </div>
          <h1 className="asr-intro-title">ASR GROUP</h1>
        </div>
      )}

      {/* ── Step 2: Main Full View — 3-Image Slideshow, Top-Left Logo, Centered Compact Card ── */}
      <div className="asr-full-page">
        <div className="asr-theme-toggle">
          <ThemeToggle />
        </div>
        {/* Full Screen 3-Image Rotating Background Slideshow */}
        <div className="asr-bg-container">
          {BG_IMAGES.map((imgSrc, idx) => (
            <div
              key={imgSrc}
              className={`asr-bg-slide ${idx === currentBgIndex ? "asr-bg-slide--active" : ""}`}
              style={{ backgroundImage: `url('${imgSrc}')` }}
            />
          ))}
          <div className="asr-bg-overlay" />
        </div>

        {/* Brand Logo in Top-Left Corner — No Box, Clean Float */}
        <header className="asr-header-left">
          <div className="asr-brand-badge">
            <Image
              src="/groups-finalized.png"
              alt="ASR GROUP Logo"
              width={70}
              height={70}
              className="asr-logo-img"
              priority
              unoptimized
            />
            <span className="asr-brand-title">ASR GROUP</span>
          </div>
        </header>

        {/* Centered Compact Login Card */}
        <main className="asr-center-container">
          <div className="asr-login-card">
            {/* Card Header */}
            <div className="asr-card-header">
              <h2 className="asr-card-title">Sign In</h2>
              <p className="asr-card-subtitle">
                Enter your credentials to access the ASR portal
              </p>
            </div>

            {/* Form */}
            <form onSubmit={handleSubmit} className="asr-form" noValidate>
              {/* Username Field */}
              <div
                className={`asr-field ${focusedField === "username" ? "asr-field--focused" : ""
                  } ${error && !form.username ? "asr-field--error" : ""}`}
              >
                <label htmlFor="asr-username" className="asr-label">
                  Username or Email
                </label>
                <div className="asr-input-wrapper">
                  <User size={17} className="asr-input-icon" />
                  <input
                    id="asr-username"
                    name="username"
                    type="text"
                    placeholder="Enter username or email"
                    value={form.username}
                    onChange={handleChange}
                    onFocus={() => setFocusedField("username")}
                    onBlur={() => setFocusedField(null)}
                    className="asr-input-field"
                    disabled={loading || success}
                    autoComplete="username"
                    required
                    aria-invalid={Boolean(error && !form.username.trim())}
                    suppressHydrationWarning
                  />
                </div>
              </div>

              {/* Password Field */}
              <div
                className={`asr-field ${focusedField === "password" ? "asr-field--focused" : ""
                  } ${error && !form.password ? "asr-field--error" : ""}`}
              >
                <label htmlFor="asr-password" className="asr-label">
                  Password
                </label>
                <div className="asr-input-wrapper">
                  <Lock size={17} className="asr-input-icon" />
                  <input
                    id="asr-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter password"
                    value={form.password}
                    onChange={handleChange}
                    onFocus={() => setFocusedField("password")}
                    onBlur={() => setFocusedField(null)}
                    className="asr-input-field"
                    disabled={loading || success}
                    autoComplete="current-password"
                    required
                    aria-invalid={Boolean(error && !form.password.trim())}
                  />
                  <button
                    type="button"
                    className="asr-eye-toggle"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {/* Remember Me */}
              <div className="asr-checkbox-row">
                <label className="asr-checkbox-label">
                  <input
                    type="checkbox"
                    name="rememberMe"
                    checked={form.rememberMe}
                    onChange={handleChange}
                    disabled={loading || success}
                  />
                  <span className="asr-checkbox-box" />
                  <span className="asr-checkbox-text">Keep this tab signed in</span>
                </label>
              </div>

              {/* Error Message */}
              {error && (
                <div className="asr-error-alert" role="alert">
                  <span>{error}</span>
                </div>
              )}

              {/* Submit Button */}
              <button
                type="submit"
                className={`asr-submit-btn ${loading ? "asr-submit-btn--loading" : ""
                  } ${success ? "asr-submit-btn--success" : ""}`}
                disabled={loading || success}
              >
                <span className="asr-btn-shine" />
                {success ? (
                  <span>Access Granted...</span>
                ) : loading ? (
                  <>
                    <span className="asr-btn-spinner" />
                    <span>Authenticating...</span>
                  </>
                ) : (
                  <>
                    <span className="asr-btn-text">Sign In</span>
                    <span className="asr-btn-icon-wrap">
                      <ArrowRight size={16} />
                    </span>
                  </>
                )}
              </button>
            </form>
          </div>
        </main>

        {/* Footer */}
        <footer className="asr-footer">
          <span>© 2026 ASR GROUP. All Rights Reserved.</span>
        </footer>
      </div>
    </div>
  );
}
