"use client";

import "./login.css";
import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import {
  Eye,
  EyeOff,
  Lock,
  User,
  ArrowRight,
  ShieldCheck,
  ShieldAlert,
} from "lucide-react";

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

interface ScenerySlide {
  src: string;
  position: string;
}

const SCENERY_SLIDES: ScenerySlide[] = [
  { src: "/login-bg-beach-2.jpg", position: "center center" },
  { src: "/login-bg-mountains.jpg", position: "center center" },
  { src: "/login-bg-desert.jpg", position: "center center" },
  { src: "/login-bg-4.jpg", position: "center center" },
  { src: "/login-bg-beach.jpg", position: "center center" },
  { src: "/login-bg-5.jpg", position: "center center" },
  { src: "/login-bg-6.jpg", position: "center center" },
  { src: "/login-bg-1.jpg", position: "center center" },
  { src: "/login-bg-3.jpg", position: "center center" },
];

type AuthVisualPhase = "idle" | "checking" | "verified";

export default function LoginPage() {
  const [animPhase, setAnimPhase] = useState<"intro" | "docking" | "ready">("intro");
  const [currentBgIndex, setCurrentBgIndex] = useState(0);

  const [form, setForm] = useState<LoginCredentials>({
    username: "",
    password: "",
    rememberMe: true,
  });
  const [showPassword, setShowPassword] = useState(false);
  const [authPhase, setAuthPhase] = useState<AuthVisualPhase>("idle");
  const [error, setError] = useState("");
  const [focusedField, setFocusedField] = useState<"username" | "password" | null>(null);
  const redirectTimerRef = useRef<number | null>(null);

  // Opening sequence: center emblem showcase -> smooth diagonal glide into top-left corner
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dockTimer = window.setTimeout(
      () => setAnimPhase(reduced ? "ready" : "docking"),
      reduced ? 0 : 950
    );
    const readyTimer = window.setTimeout(() => setAnimPhase("ready"), reduced ? 0 : 1700);
    return () => {
      window.clearTimeout(dockTimer);
      window.clearTimeout(readyTimer);
    };
  }, []);

  // Rotate beach, mountain, desert & city skyline scenery backgrounds cleanly
  useEffect(() => {
    if (animPhase === "intro") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const bgTimer = window.setInterval(() => {
      setCurrentBgIndex((prev) => (prev + 1) % SCENERY_SLIDES.length);
    }, 5500);
    return () => window.clearInterval(bgTimer);
  }, [animPhase]);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current !== null) {
        window.clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = e.target;
    setForm((p) => ({ ...p, [name]: type === "checkbox" ? checked : value }));
    if (error) setError("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authPhase !== "idle") return;

    if (!form.username.trim()) {
      setError("Please enter your username or email.");
      return;
    }
    if (!form.password.trim()) {
      setError("Please enter your password.");
      return;
    }

    setAuthPhase("checking");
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
        throw new Error(
          payload.error || "Invalid username or password. Please verify your credentials."
        );
      }

      const res = payload.data;
      // Keep the active tab isolated even when another account is open in a
      // different tab. Tokens stay in sessionStorage so they cannot be shared
      // through the browser's origin-wide localStorage or cookie jar.
      sessionStorage.setItem("asr_token", res.token);
      sessionStorage.setItem("asr_user", JSON.stringify(res.user));
      localStorage.removeItem("asr_token");
      localStorage.removeItem("asr_user");

      setAuthPhase("verified");

      const requestedPath = new URLSearchParams(window.location.search).get("next");
      const target =
        res.redirectTo === "/partner"
          ? "/partner"
          : requestedPath && requestedPath.startsWith("/") && !requestedPath.startsWith("//")
            ? requestedPath
            : res.redirectTo || "/dashboard";

      const redirectDelay = window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 0
        : 650;
      redirectTimerRef.current = window.setTimeout(() => {
        window.location.replace(target);
      }, redirectDelay);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setError("The sign-in service took too long to respond. Please try again.");
      } else if (err instanceof TypeError && err.message.toLowerCase().includes("fetch")) {
        setError("Unable to reach the sign-in service. Check the connection and try again.");
      } else {
        setError(err instanceof Error ? err.message : "Authentication failed.");
      }
      setAuthPhase("idle");
    } finally {
      window.clearTimeout(timeout);
    }
  };

  const isBusy = authPhase !== "idle";

  return (
    <div className={`asr-login-root asr-phase-${animPhase}`}>
      {/* ── Opening Emblem Showcase Curtain ── */}
      {animPhase !== "ready" && (
        <div
          className={`asr-intro-curtain ${animPhase === "docking" ? "asr-intro-curtain--fade" : ""}`}
          onClick={() => setAnimPhase("ready")}
          aria-hidden="true"
        >
          <div className="asr-intro-aura" />
          <div className="asr-intro-ring asr-intro-ring--outer" />
          <div className="asr-intro-ring asr-intro-ring--inner" />
        </div>
      )}

      {/* ── Rotating Beach, Mountain, Desert & Skyline Scenery ── */}
      <div className="asr-bg-container" aria-hidden="true">
        {SCENERY_SLIDES.map((slide, idx) => (
          <div
            key={slide.src}
            className={`asr-bg-slide ${idx === currentBgIndex ? "asr-bg-slide--active" : ""}`}
            style={{
              backgroundImage: `url('${slide.src}')`,
              backgroundPosition: slide.position,
            }}
          />
        ))}
        <div className="asr-bg-overlay" />
        <div className="asr-ambient-orb asr-ambient-orb--left" />
        <div className="asr-ambient-orb asr-ambient-orb--right" />
      </div>

      {/* ── Clean Box-Free Brand Dock: Center Intro -> Top-Left Corner Glide ── */}
      <header
        className={`asr-brand-dock ${
          animPhase === "intro" ? "asr-brand-dock--intro" : "asr-brand-dock--corner"
        }`}
      >
        <div className="asr-brand-badge">
          <div className="asr-logo-clean">
            <span className="asr-logo-sheen" />
            <Image
              src="/groups-finalized.png"
              alt="ASR GROUP Logo"
              width={84}
              height={84}
              className="asr-logo-img"
              priority
              unoptimized
            />
          </div>
          <span className="asr-brand-title">ASR GROUP</span>
        </div>
      </header>

      {/* ── Centered Luxury Glass Login Stage ── */}
      <div className="asr-full-page">
        <main className="asr-center-container">
          <div className="asr-login-card">
            <div className="asr-card-top-beam" />
            <div className="asr-card-glow" />

            <div className="asr-card-header">
              <h2 className="asr-card-title">Sign In</h2>
              <div className="asr-card-divider" />
            </div>

            <form onSubmit={handleSubmit} className="asr-form" noValidate>
              {/* Username */}
              <div
                className={`asr-field ${focusedField === "username" ? "asr-field--focused" : ""} ${
                  error && !form.username ? "asr-field--error" : ""
                }`}
              >
                <label htmlFor="asr-username" className="asr-label">
                  Username or Email
                </label>
                <div className="asr-input-wrapper">
                  <User size={16} className="asr-input-icon" />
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
                    disabled={isBusy}
                    autoComplete="username"
                    required
                    aria-invalid={Boolean(error && !form.username.trim())}
                    suppressHydrationWarning
                  />
                </div>
              </div>

              {/* Password */}
              <div
                className={`asr-field ${focusedField === "password" ? "asr-field--focused" : ""} ${
                  error && !form.password ? "asr-field--error" : ""
                }`}
              >
                <label htmlFor="asr-password" className="asr-label">
                  Password
                </label>
                <div className="asr-input-wrapper">
                  <Lock size={16} className="asr-input-icon" />
                  <input
                    id="asr-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter password"
                    value={form.password}
                    onChange={handleChange}
                    onFocus={() => setFocusedField("password")}
                    onBlur={() => setFocusedField(null)}
                    className="asr-input-field asr-input-field--pw"
                    disabled={isBusy}
                    autoComplete="current-password"
                    required
                    aria-invalid={Boolean(error && !form.password.trim())}
                  />
                  <button
                    type="button"
                    className="asr-eye-toggle"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    disabled={isBusy}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {/* Keep signed in */}
              <div className="asr-checkbox-row">
                <label className="asr-checkbox-label">
                  <input
                    type="checkbox"
                    name="rememberMe"
                    checked={form.rememberMe}
                    onChange={handleChange}
                    disabled={isBusy}
                  />
                  <span className="asr-checkbox-box" />
                  <span className="asr-checkbox-text">Keep this tab signed in</span>
                </label>
              </div>

              {/* Error Banner */}
              {error && (
                <div className="asr-error-alert" role="alert">
                  <ShieldAlert size={14} className="shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Enterprise Sign In CTA Button with In-Button Security Verification Effects */}
              <button
                type="submit"
                className={`asr-submit-btn ${
                  authPhase === "checking" ? "asr-submit-btn--loading" : ""
                } ${authPhase === "verified" ? "asr-submit-btn--success" : ""}`}
                disabled={isBusy}
              >
                <span className="asr-btn-shine" />
                {authPhase === "checking" && <span className="asr-btn-scan-bar" />}
                {authPhase === "verified" ? (
                  <>
                    <ShieldCheck size={17} className="asr-btn-shield-pop" />
                    <span>Policy Verified · Signing In</span>
                  </>
                ) : authPhase === "checking" ? (
                  <>
                    <span className="asr-btn-spinner" />
                    <span>Verifying Security Policy...</span>
                  </>
                ) : (
                  <>
                    <span className="asr-btn-text">Sign In</span>
                    <ArrowRight size={16} className="asr-btn-arrow" />
                  </>
                )}
              </button>
            </form>
          </div>
        </main>

        <footer className="asr-footer">
          <span>© 2026 ASR GROUP. All Rights Reserved.</span>
        </footer>
      </div>
    </div>
  );
}
