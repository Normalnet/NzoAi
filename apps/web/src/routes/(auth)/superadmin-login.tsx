import React, { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { signIn, signOut } from "../../lib/auth-client";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Lock, Mail, ShieldCheck, ArrowRight, Sparkles, AlertTriangle, ArrowLeft } from "lucide-react";

export const Route = createFileRoute("/(auth)/superadmin-login")({
  component: SuperadminLoginPage,
});

function SuperadminLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const isDev = import.meta.env.DEV;

  const fillSuperAdmin = () => {
    setEmail("founder@nzoai.com");
    setPassword("admin123456");
    setError("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const res = await signIn.email({
        email,
        password,
      });

      if (res.error) {
        setError(res.error.message || "Invalid superadmin credentials");
        setLoading(false);
        return;
      }

      const limitsRes = await fetch("/api/subscription/limits", { credentials: "include" });
      if (limitsRes.ok) {
        const limitsData = await limitsRes.json();
        if (!limitsData.isSuperAdmin) {
          await signOut();
          setError(
            "Access Denied: This account does not have Platform Superadmin privileges. Please use the workspace login."
          );
          setLoading(false);
          return;
        }
      }

      window.location.href = "/superadmin";
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center p-4 sm:p-6 bg-[#FAFAFB] relative overflow-hidden font-sans text-zinc-900">
      {/* Subtle Ambient Background Mesh */}
      <div
        className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[720px] h-[420px] rounded-full opacity-20 blur-3xl"
        style={{
          background: "radial-gradient(circle, #800020 0%, #e11d48 45%, transparent 75%)",
        }}
      />

      <div className="w-full max-w-[420px] relative z-10 space-y-6">
        {/* Top Brand Pill */}
        <div className="flex flex-col items-center text-center space-y-3">
          <Link to="/" className="inline-flex items-center gap-2.5 group">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#800020] to-[#a31238] text-white flex items-center justify-center font-black text-lg shadow-lg shadow-[#800020]/20 group-hover:scale-105 transition-transform">
              N
            </div>
          </Link>
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#800020]/8 border border-[#800020]/15 text-[#800020] text-[11px] font-semibold tracking-wide uppercase">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Control Plane Access</span>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-zinc-950 pt-1">
              NzoAI Superadmin
            </h1>
            <p className="text-sm text-zinc-500 max-w-xs mx-auto">
              Authenticate with your operator credentials to manage tenants, AI routing, and infrastructure.
            </p>
          </div>
        </div>

        {/* Main Elevation Card */}
        <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-[0_2px_8px_rgba(15,23,42,0.04),0_16px_40px_rgba(15,23,42,0.06)] p-6 sm:p-8 space-y-5">
          {isDev && (
            <div className="p-3.5 bg-zinc-50 border border-zinc-200/80 rounded-xl text-xs flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-zinc-600">
                <Sparkles className="w-3.5 h-3.5 text-[#800020] shrink-0" />
                <span>Local dev seed credentials available</span>
              </div>
              <button
                type="button"
                onClick={fillSuperAdmin}
                className="text-xs font-semibold text-[#800020] hover:text-[#600018] underline underline-offset-2 shrink-0 cursor-pointer"
              >
                Auto-fill
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <span className="leading-relaxed">{error}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-zinc-700">Operator Email</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <Input
                  type="email"
                  placeholder="operator@yourdomain.com"
                  className="pl-10 h-10 text-sm bg-zinc-50/50 border-zinc-200 text-zinc-900 placeholder:text-zinc-400 focus-visible:ring-[#800020] rounded-xl"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-zinc-700">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <Input
                  type="password"
                  placeholder="••••••••••••"
                  className="pl-10 h-10 text-sm bg-zinc-50/50 border-zinc-200 text-zinc-900 placeholder:text-zinc-400 focus-visible:ring-[#800020] rounded-xl"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            </div>

            <Button
              type="submit"
              className="w-full h-10 text-sm font-semibold gap-2 bg-[#800020] hover:bg-[#68001a] text-white rounded-xl shadow-md shadow-[#800020]/15 transition-all cursor-pointer"
              disabled={loading}
            >
              <span>{loading ? "Verifying Privileges..." : "Enter Control Center"}</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          </form>
        </div>

        <div className="text-center">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to Workspace Sign In</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
