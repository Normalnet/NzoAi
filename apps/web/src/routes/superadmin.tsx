import React, { useState, useEffect, useMemo } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Crown,
  Users,
  Building2,
  Bot,
  MessageSquare,
  ShieldCheck,
  RefreshCw,
  AlertTriangle,
  Server,
  ArrowLeft,
  Search,
  CheckCircle2,
  ExternalLink,
  Edit2,
  Trash2,
  Plus,
  X,
  Key,
  Database,
  Cpu,
  LogIn,
  Sliders,
  Sparkles,
  ShieldAlert,
  Star,
  Activity,
  Menu,
  Sun,
  Moon,
  Globe,
  Check,
  Copy,
  LogOut,
  Zap,
  HardDrive,
  Radio,
} from "lucide-react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { signOut } from "../lib/auth-client";

export const Route = createFileRoute("/superadmin")({
  component: SuperadminPortalPage,
});

type ActiveTab = "models" | "organizations" | "users" | "chatbots" | "telemetry";

const MODEL_PRESETS = [
  {
    id: "gpt-6-luna",
    displayName: "NzoOpen 6 Luna",
    provider: "openai",
    category: "reasoning",
    badge: "Default",
    description:
      "Next-gen OpenAI GPT-6 Luna intelligence with native tool reasoning, ultra-fast synthesis, and low token cost.",
  },
  {
    id: "gemini-2.0-flash",
    displayName: "NzoGem 3 Cool",
    provider: "google",
    category: "fast",
    badge: "Ultra Fast",
    description:
      "Google Gemini 2.0 Flash engine with instantaneous generation, multimodal understanding, and high throughput.",
  },
  {
    id: "gemini-1.5-pro",
    displayName: "NzoGem 3 Pro",
    provider: "google",
    category: "reasoning",
    badge: "Long Context",
    description:
      "Massive context window for deep analysis of extensive documents, PDFs, and intricate company knowledge.",
  },
  {
    id: "gpt-4o",
    displayName: "NzoOpen 4 Basic",
    provider: "openai",
    category: "balanced",
    badge: "Flagship",
    description:
      "OpenAI flagship intelligence for complex customer troubleshooting, multilingual nuance, and logic synthesis.",
  },
  {
    id: "gpt-4o-mini",
    displayName: "NzoOpen Mini Fast",
    provider: "openai",
    category: "fast",
    badge: "Fast & Light",
    description:
      "Cost-optimized, ultra-low latency model designed for high-volume customer conversation deflection.",
  },
  {
    id: "o3-mini",
    displayName: "NzoReason Mini",
    provider: "openai",
    category: "reasoning",
    badge: "Deep Thought",
    description:
      "OpenAI deliberate reasoning engine with chain-of-thought verification for high-precision technical answers.",
  },
  {
    id: "claude-3-5-sonnet",
    displayName: "NzoClaude 3 Smart",
    provider: "anthropic",
    category: "pro",
    badge: "Nuanced Voice",
    description:
      "Anthropic Claude 3.5 Sonnet known for articulate, polite, and deeply contextual customer support tone.",
  },
  {
    id: "deepseek-chat",
    displayName: "NzoSeek V3 Fast",
    provider: "custom",
    category: "fast",
    badge: "Cost Saver",
    description:
      "DeepSeek V3 model offering remarkable efficiency and high conversational accuracy at minimal token cost.",
  },
];

function getProviderStyle(provider: string, isDark: boolean) {
  const p = (provider || "custom").toLowerCase();
  if (p === "openai") {
    return isDark
      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
      : "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (p === "google") {
    return isDark
      ? "bg-sky-500/15 text-sky-300 border-sky-500/30"
      : "bg-sky-50 text-sky-700 border-sky-200";
  }
  if (p === "anthropic") {
    return isDark
      ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
      : "bg-amber-50 text-amber-800 border-amber-200";
  }
  if (p === "groq") {
    return isDark
      ? "bg-orange-500/15 text-orange-300 border-orange-500/30"
      : "bg-orange-50 text-orange-700 border-orange-200";
  }
  return isDark
    ? "bg-violet-500/15 text-violet-300 border-violet-500/30"
    : "bg-violet-50 text-violet-700 border-violet-200";
}

function getPlanBadgeStyle(plan: string, isDark: boolean) {
  const tier = (plan || "starter").toLowerCase();
  if (tier.includes("enterprise") || tier.includes("master")) {
    return isDark
      ? "bg-[#800020]/30 text-rose-200 border-rose-500/40"
      : "bg-[#800020]/10 text-[#800020] border-[#800020]/25";
  }
  if (tier.includes("pro")) {
    return isDark
      ? "bg-indigo-500/15 text-indigo-300 border-indigo-500/30"
      : "bg-indigo-50 text-indigo-700 border-indigo-200";
  }
  if (tier.includes("growth")) {
    return isDark
      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
      : "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  return isDark
    ? "bg-zinc-800 text-zinc-300 border-zinc-700"
    : "bg-zinc-100 text-zinc-700 border-zinc-200";
}

function SuperadminPortalPage() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      return window.localStorage.getItem("nzoai-superadmin-theme") === "dark";
    }
    return false;
  });

  const toggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        window.localStorage.setItem("nzoai-superadmin-theme", next ? "dark" : "light");
      }
      return next;
    });
  };

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [data, setData] = useState<any>(null);
  const [systemStatus, setSystemStatus] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Search & Filter States
  const [orgSearch, setOrgSearch] = useState("");
  const [orgPlanFilter, setOrgPlanFilter] = useState("all");
  const [userSearch, setUserSearch] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState("all");
  const [modelSearch, setModelSearch] = useState("");
  const [modelProviderFilter, setModelProviderFilter] = useState("all");
  const [botSearch, setBotSearch] = useState("");

  const [activeTab, setActiveTab] = useState<ActiveTab>("models");

  // --- Modals State ---
  const [isCreatingOrg, setIsCreatingOrg] = useState(false);
  const [newOrgName, setNewOrgName] = useState("");
  const [newOrgSlug, setNewOrgSlug] = useState("");
  const [newOrgTier, setNewOrgTier] = useState("enterprise");
  const [newOrgCredits, setNewOrgCredits] = useState<number>(10000);

  const [editingOrg, setEditingOrg] = useState<any | null>(null);
  const [editOrgName, setEditOrgName] = useState("");
  const [editOrgSlug, setEditOrgSlug] = useState("");
  const [editOrgTier, setEditOrgTier] = useState("enterprise");
  const [editOrgCredits, setEditOrgCredits] = useState<number>(0);

  const [managingFeaturesOrg, setManagingFeaturesOrg] = useState<any | null>(null);
  const [featuresSaving, setFeaturesSaving] = useState(false);
  const [featuresState, setFeaturesState] = useState({
    allowWebsiteCrawl: true,
    allowCustomBranding: true,
    allowLiveEscalation: true,
    allowDocumentUploads: true,
    allowMultiModel: true,
  });

  const [isCreatingUser, setIsCreatingUser] = useState(false);
  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
  const [newUserRole, setNewUserRole] = useState("user");
  const [newUserOrgId, setNewUserOrgId] = useState("");

  const [resettingUser, setResettingUser] = useState<any | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState("");

  const [modelsList, setModelsList] = useState<any[]>([]);
  const [isAddingModel, setIsAddingModel] = useState(false);
  const [editingModel, setEditingModel] = useState<any | null>(null);
  const [modelFormId, setModelFormId] = useState("");
  const [modelFormName, setModelFormName] = useState("");
  const [modelFormProvider, setModelFormProvider] = useState("google");
  const [modelFormBadge, setModelFormBadge] = useState("Ultra Fast");
  const [modelFormCategory, setModelFormCategory] = useState("fast");
  const [modelFormDesc, setModelFormDesc] = useState("");
  const [modelFormApiKey, setModelFormApiKey] = useState("");
  const [modelFormEndpoint, setModelFormEndpoint] = useState("");
  const [modelFormTier, setModelFormTier] = useState("all");
  const [modelFormTemp, setModelFormTemp] = useState(70);
  const [modelFormDefault, setModelFormDefault] = useState(false);
  const [modelSaving, setModelSaving] = useState(false);

  const [feedbackMsg, setFeedbackMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Close active modal on Escape key
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsAddingModel(false);
        setIsCreatingOrg(false);
        setEditingOrg(null);
        setManagingFeaturesOrg(null);
        setIsCreatingUser(false);
        setResettingUser(null);
        setMobileNavOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const showFeedback = (text: string, type: "success" | "error" = "success") => {
    setFeedbackMsg({ type, text });
    setTimeout(() => setFeedbackMsg(null), 5000);
  };

  const copyToClipboard = (val: string) => {
    navigator.clipboard?.writeText(val);
    setCopiedId(val);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const fetchData = async (isBackgroundRefresh = false) => {
    if (isBackgroundRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const [overviewRes, modelsRes] = await Promise.all([
        fetch("/api/superadmin/overview", { headers: { Accept: "application/json" }, credentials: "include" }),
        fetch("/api/superadmin/models", { headers: { Accept: "application/json" }, credentials: "include" }),
      ]);

      if (!overviewRes.ok) {
        if (overviewRes.status === 401 || overviewRes.status === 403) {
          window.location.href = "/superadmin-login";
          return;
        }
        const err = await overviewRes.json().catch(() => ({}));
        setError(err.error || `HTTP ${overviewRes.status}: Access restricted`);
      } else {
        const overviewData = await overviewRes.json();
        setData(overviewData);
      }

      if (modelsRes.ok) {
        const mData = await modelsRes.json();
        if (Array.isArray(mData?.models)) {
          setModelsList(mData.models);
        }
      }

      fetch("/api/system-status", { headers: { Accept: "application/json" }, credentials: "include" })
        .then((res) => (res.ok ? res.json() : null))
        .then((sData) => {
          if (sData) setSystemStatus(sData);
        })
        .catch(() => {});
    } catch (err: any) {
      setError(err.message || "Failed to load superadmin overview");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData(false);
  }, []);

  const applyModelPreset = (preset: (typeof MODEL_PRESETS)[0]) => {
    setModelFormId(preset.id);
    setModelFormName(preset.displayName);
    setModelFormProvider(preset.provider);
    setModelFormCategory(preset.category);
    setModelFormBadge(preset.badge);
    setModelFormDesc(preset.description);
  };

  const openAddModel = () => {
    setEditingModel(null);
    setModelFormId("");
    setModelFormName("");
    setModelFormProvider("google");
    setModelFormCategory("fast");
    setModelFormBadge("Ultra Fast");
    setModelFormDesc("");
    setModelFormApiKey("");
    setModelFormEndpoint("");
    setModelFormTier("all");
    setModelFormTemp(70);
    setModelFormDefault(false);
    setIsAddingModel(true);
  };

  const openEditModel = (model: any) => {
    setEditingModel(model);
    setModelFormId(model.id);
    setModelFormName(model.displayName);
    setModelFormProvider(model.provider || "openai");
    setModelFormCategory(model.category || "standard");
    setModelFormBadge(model.badge || "");
    setModelFormDesc(model.description || "");
    setModelFormApiKey(model.apiKey || "");
    setModelFormEndpoint(model.apiEndpoint || "");
    setModelFormTier(model.tierRequired || "all");
    setModelFormTemp(model.temperature ?? 70);
    setModelFormDefault(Boolean(model.isDefault));
    setIsAddingModel(true);
  };

  const handleSaveModel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modelFormId || !modelFormName) return;

    setModelSaving(true);
    try {
      const res = await fetch("/api/superadmin/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: modelFormId,
          displayName: modelFormName,
          provider: modelFormProvider,
          category: modelFormCategory,
          badge: modelFormBadge,
          description: modelFormDesc,
          apiKey: modelFormApiKey || null,
          apiEndpoint: modelFormEndpoint || null,
          tierRequired: modelFormTier,
          temperature: Number(modelFormTemp),
          isDefault: modelFormDefault,
          isActive: editingModel ? editingModel.isActive !== false : true,
        }),
      });

      const resData = await res.json();
      if (!res.ok) {
        showFeedback(resData.error || "Failed to save AI model", "error");
      } else {
        showFeedback(`Model "${modelFormName}" saved to platform catalog.`);
        setIsAddingModel(false);
        if (Array.isArray(resData?.models)) {
          setModelsList(resData.models);
        } else {
          fetchData(true);
        }
      }
    } catch (err: any) {
      showFeedback(err.message || "Failed to save model", "error");
    } finally {
      setModelSaving(false);
    }
  };

  const handleToggleModelActive = async (model: any) => {
    try {
      const res = await fetch("/api/superadmin/models", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: model.id, isActive: !model.isActive }),
      });
      const resData = await res.json();
      if (res.ok && Array.isArray(resData?.models)) {
        setModelsList(resData.models);
        showFeedback(`Model "${model.displayName}" ${!model.isActive ? "enabled" : "disabled"}.`);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleSetModelDefault = async (model: any) => {
    try {
      const res = await fetch("/api/superadmin/models", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: model.id, isDefault: true }),
      });
      const resData = await res.json();
      if (res.ok && Array.isArray(resData?.models)) {
        setModelsList(resData.models);
        showFeedback(`"${model.displayName}" is now the platform default model.`);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleDeleteModel = async (model: any) => {
    if (!confirm(`Remove "${model.displayName}" (${model.id}) from the platform catalog?`)) {
      return;
    }
    try {
      const res = await fetch(`/api/superadmin/models?id=${encodeURIComponent(model.id)}`, {
        method: "DELETE",
      });
      const resData = await res.json();
      if (res.ok && Array.isArray(resData?.models)) {
        setModelsList(resData.models);
        showFeedback(`Model "${model.displayName}" removed.`);
      }
    } catch (e: any) {
      showFeedback(e.message || "Failed to delete model", "error");
    }
  };

  const handleCreateOrganization = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/superadmin/organization/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newOrgName,
          slug: newOrgSlug,
          planTier: newOrgTier,
          initialCredits: Number(newOrgCredits) || 5000,
        }),
      });

      const resData = await res.json();
      if (!res.ok) {
        showFeedback(resData.error || "Failed to create workspace", "error");
      } else {
        showFeedback(`Workspace "${newOrgName}" created successfully.`);
        setIsCreatingOrg(false);
        setNewOrgName("");
        setNewOrgSlug("");
        fetchData(true);
      }
    } catch (err: any) {
      showFeedback(err.message || "Error creating workspace", "error");
    }
  };

  const handleSaveOrganization = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOrg) return;

    try {
      const res = await fetch("/api/superadmin/organization/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId: editingOrg.id,
          name: editOrgName,
          slug: editOrgSlug,
          planTier: editOrgTier,
          addCredits: Number(editOrgCredits) || 0,
        }),
      });

      const resData = await res.json();
      if (!res.ok) {
        showFeedback(resData.error || "Failed to update workspace", "error");
      } else {
        showFeedback(`Workspace "${editOrgName}" updated.`);
        setEditingOrg(null);
        fetchData(true);
      }
    } catch (err: any) {
      showFeedback(err.message || "Error updating workspace", "error");
    }
  };

  const openManageFeatures = (org: any) => {
    const existingFeatures = org?.parsedMetadata?.features || {};
    setFeaturesState({
      allowWebsiteCrawl: existingFeatures.allowWebsiteCrawl ?? true,
      allowCustomBranding: existingFeatures.allowCustomBranding ?? true,
      allowLiveEscalation: existingFeatures.allowLiveEscalation ?? true,
      allowDocumentUploads: existingFeatures.allowDocumentUploads ?? true,
      allowMultiModel: existingFeatures.allowMultiModel ?? true,
    });
    setManagingFeaturesOrg(org);
  };

  const handleSaveOrgFeatures = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managingFeaturesOrg) return;
    setFeaturesSaving(true);
    try {
      const res = await fetch("/api/superadmin/organization/features", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId: managingFeaturesOrg.id,
          features: featuresState,
        }),
      });
      const resData = await res.json();
      if (!res.ok) {
        showFeedback(resData.error || "Failed to update feature flags", "error");
      } else {
        showFeedback(`Feature overrides saved for "${managingFeaturesOrg.name}".`);
        setManagingFeaturesOrg(null);
        fetchData(true);
      }
    } catch (err: any) {
      showFeedback(err.message || "Error saving feature overrides", "error");
    } finally {
      setFeaturesSaving(false);
    }
  };

  const handleDeleteOrganization = async (orgId: string, orgName: string) => {
    if (!confirm(`Permanently delete workspace "${orgName}" (${orgId}) and all its chatbots?`)) {
      return;
    }

    try {
      const res = await fetch("/api/superadmin/organization/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId: orgId }),
      });

      const resData = await res.json();
      if (!res.ok) {
        showFeedback(resData.error || "Failed to delete workspace", "error");
      } else {
        showFeedback(`Workspace "${orgName}" deleted.`);
        fetchData(true);
      }
    } catch (err: any) {
      showFeedback(err.message || "Error deleting workspace", "error");
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/superadmin/user/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newUserName,
          email: newUserEmail,
          password: newUserPassword,
          role: newUserRole,
          organizationId: newUserOrgId || undefined,
        }),
      });

      const resData = await res.json();
      if (!res.ok) {
        showFeedback(resData.error || "Failed to create user", "error");
      } else {
        showFeedback(`Account created for "${newUserEmail}".`);
        setIsCreatingUser(false);
        setNewUserName("");
        setNewUserEmail("");
        setNewUserPassword("");
        fetchData(true);
      }
    } catch (err: any) {
      showFeedback(err.message || "Error creating user", "error");
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resettingUser || !resetPasswordVal) return;

    try {
      const res = await fetch("/api/superadmin/user/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: resettingUser.id,
          newPassword: resetPasswordVal,
        }),
      });

      const resData = await res.json();
      if (!res.ok) {
        showFeedback(resData.error || "Failed to reset password", "error");
      } else {
        showFeedback(`Password updated for ${resettingUser.email}.`);
        setResettingUser(null);
        setResetPasswordVal("");
      }
    } catch (err: any) {
      showFeedback(err.message || "Error resetting password", "error");
    }
  };

  const handleImpersonateUser = async (userRecord: any) => {
    if (
      !confirm(
        `Start an audited 1-hour support session as ${userRecord.name} (${userRecord.email})? You will be redirected to their workspace.`
      )
    ) {
      return;
    }

    try {
      const res = await fetch("/api/superadmin/user/impersonate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: userRecord.id }),
      });

      const resData = await res.json();
      if (!res.ok) {
        showFeedback(resData.error || "Failed to initiate impersonation session", "error");
      } else {
        window.location.href = resData.redirectUrl || resData.redirectTo || "/admin/overview";
      }
    } catch (err: any) {
      showFeedback(err.message || "Error accessing user account", "error");
    }
  };

  const handleDeleteUser = async (userRecord: any) => {
    if (!confirm(`Permanently delete user account "${userRecord.email}"?`)) {
      return;
    }
    try {
      const res = await fetch("/api/superadmin/user/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: userRecord.id }),
      });
      const resData = await res.json();
      if (!res.ok) {
        showFeedback(resData.error || "Failed to delete user", "error");
      } else {
        showFeedback(`User "${userRecord.email}" deleted.`);
        fetchData(true);
      }
    } catch (err: any) {
      showFeedback(err.message || "Error deleting user", "error");
    }
  };

  const handleDeleteChatbot = async (bot: any) => {
    if (!confirm(`Delete chatbot "${bot.name}" and its indexed knowledge base?`)) {
      return;
    }
    try {
      const res = await fetch("/api/superadmin/chatbot/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatbotId: bot.id }),
      });
      const resData = await res.json();
      if (!res.ok) {
        showFeedback(resData.error || "Failed to delete chatbot", "error");
      } else {
        showFeedback(`Chatbot "${bot.name}" deleted.`);
        fetchData(true);
      }
    } catch (err: any) {
      showFeedback(err.message || "Error deleting chatbot", "error");
    }
  };

  const organizations = data?.organizations || [];
  const users = data?.users || [];
  const chatbots = data?.chatbots || [];

  const filteredOrgs = useMemo(
    () =>
      organizations.filter((org: any) => {
        const q = orgSearch.toLowerCase();
        const resolvedPlan = (org.planTier || org.plan || "starter").toLowerCase();
        const matchQ =
          !q ||
          org.name?.toLowerCase().includes(q) ||
          org.slug?.toLowerCase().includes(q) ||
          org.id?.toLowerCase().includes(q);
        const matchPlan = orgPlanFilter === "all" || resolvedPlan.includes(orgPlanFilter.toLowerCase());
        return matchQ && matchPlan;
      }),
    [organizations, orgSearch, orgPlanFilter]
  );

  const filteredUsers = useMemo(
    () =>
      users.filter((u: any) => {
        const q = userSearch.toLowerCase();
        const matchQ =
          !q ||
          u.name?.toLowerCase().includes(q) ||
          u.email?.toLowerCase().includes(q) ||
          u.organizationName?.toLowerCase().includes(q) ||
          u.id?.toLowerCase().includes(q);
        const matchRole = userRoleFilter === "all" || (u.role || "user").toLowerCase() === userRoleFilter.toLowerCase();
        return matchQ && matchRole;
      }),
    [users, userSearch, userRoleFilter]
  );

  const filteredModels = useMemo(
    () =>
      modelsList.filter((m: any) => {
        const q = modelSearch.toLowerCase();
        const matchQ =
          !q ||
          m.displayName?.toLowerCase().includes(q) ||
          m.id?.toLowerCase().includes(q) ||
          m.provider?.toLowerCase().includes(q);
        const matchProvider =
          modelProviderFilter === "all" || (m.provider || "").toLowerCase() === modelProviderFilter.toLowerCase();
        return matchQ && matchProvider;
      }),
    [modelsList, modelSearch, modelProviderFilter]
  );

  const filteredBots = useMemo(
    () =>
      chatbots.filter((b: any) => {
        const q = botSearch.toLowerCase();
        return (
          !q ||
          b.name?.toLowerCase().includes(q) ||
          b.organizationName?.toLowerCase().includes(q) ||
          b.embedToken?.toLowerCase().includes(q) ||
          b.model?.toLowerCase().includes(q)
        );
      }),
    [chatbots, botSearch]
  );

  // Adaptive Theme Tokens (Crisp Daylight Default + Obsidian Dark Option)
  const t = isDark
    ? {
        canvas: "bg-[#09090B] text-zinc-100",
        sidebar: "bg-[#0E0E11] border-zinc-800/80",
        topbar: "bg-[#09090B]/85 border-zinc-800/80",
        card: "bg-[#121216] border-zinc-800/80 shadow-[0_1px_2px_rgba(0,0,0,0.4)]",
        cardHover: "hover:border-zinc-700/90",
        subcard: "bg-[#18181D] border-zinc-800",
        tableHead: "bg-zinc-900/70 border-zinc-800 text-zinc-400",
        tableDivide: "divide-zinc-800/70",
        rowHover: "hover:bg-zinc-800/35",
        textPrimary: "text-zinc-50",
        textSecondary: "text-zinc-400",
        textMuted: "text-zinc-500",
        input: "bg-[#09090B] border-zinc-800 text-zinc-100 placeholder:text-zinc-500 focus-visible:ring-[#800020]",
        pillBar: "bg-zinc-900/90 border-zinc-800",
        pillActive: "bg-zinc-800 text-white shadow-2xs",
        pillInactive: "text-zinc-400 hover:text-zinc-200",
        modalOverlay: "bg-black/75 backdrop-blur-xs",
        modalCard: "bg-[#121216] border-zinc-800 text-zinc-100",
        ghostBtn: "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800",
      }
    : {
        canvas: "bg-[#F8F9FB] text-zinc-900",
        sidebar: "bg-white border-zinc-200/80",
        topbar: "bg-white/85 border-zinc-200/80",
        card: "bg-white border-zinc-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.03),0_6px_20px_rgba(15,23,42,0.03)]",
        cardHover: "hover:border-zinc-300 hover:shadow-[0_2px_8px_rgba(15,23,42,0.05),0_12px_28px_rgba(15,23,42,0.05)]",
        subcard: "bg-zinc-50/80 border-zinc-200/70",
        tableHead: "bg-zinc-50/90 border-zinc-200/80 text-zinc-500",
        tableDivide: "divide-zinc-200/70",
        rowHover: "hover:bg-zinc-50/80",
        textPrimary: "text-zinc-950",
        textSecondary: "text-zinc-600",
        textMuted: "text-zinc-400",
        input: "bg-white border-zinc-200 text-zinc-900 placeholder:text-zinc-400 focus-visible:ring-[#800020]",
        pillBar: "bg-zinc-100/90 border-zinc-200/70",
        pillActive: "bg-white text-zinc-950 shadow-2xs",
        pillInactive: "text-zinc-600 hover:text-zinc-900",
        modalOverlay: "bg-zinc-950/45 backdrop-blur-xs",
        modalCard: "bg-white border-zinc-200 text-zinc-900",
        ghostBtn: "text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100",
      };

  const navItems: Array<{ id: ActiveTab; label: string; sub: string; icon: any; count?: number }> = [
    {
      id: "models",
      label: "AI Model Stack",
      sub: "Providers, routing & tiers",
      icon: Cpu,
      count: modelsList.length,
    },
    {
      id: "organizations",
      label: "Workspaces",
      sub: "Tenants, plans & flags",
      icon: Building2,
      count: organizations.length,
    },
    {
      id: "users",
      label: "Users & Access",
      sub: "Accounts & impersonation",
      icon: Users,
      count: users.length,
    },
    {
      id: "chatbots",
      label: "Chatbots Fleet",
      sub: "Global deployed agents",
      icon: Bot,
      count: chatbots.length,
    },
    {
      id: "telemetry",
      label: "System & Health",
      sub: "Neon, Redis & secrets",
      icon: Server,
    },
  ];

  const sectionHeaderMeta: Record<ActiveTab, { title: string; subtitle: string }> = {
    models: {
      title: "AI Model Stack & White-Label Routing",
      subtitle:
        "Curate foundation models across OpenAI, Google Gemini, Anthropic, and custom endpoints with encrypted credentials and tier gating.",
    },
    organizations: {
      title: "Customer Workspaces & Entitlements",
      subtitle:
        "Manage multi-tenant organizations, override subscription tiers, allocate bonus credits, and toggle workspace feature flags.",
    },
    users: {
      title: "Platform Users & Support Access",
      subtitle:
        "Provision operator or customer accounts, reset credentials, and launch audited 1-hour support impersonation sessions.",
    },
    chatbots: {
      title: "Global Deployed Chatbots Fleet",
      subtitle:
        "Inspect every live AI support agent across tenants, preview hosted chat links, and monitor knowledge indexing status.",
    },
    telemetry: {
      title: "Infrastructure Telemetry & Gateway Readiness",
      subtitle:
        "Real-time health checks across Neon PostgreSQL + pgvector, Redis rate limiting, realtime escalation transport, and environment secrets.",
    },
  };

  if (loading) {
    return (
      <div className={`min-h-screen ${t.canvas} flex flex-col items-center justify-center gap-4 p-6`}>
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#800020] to-[#a31238] text-white flex items-center justify-center shadow-lg shadow-[#800020]/20">
          <RefreshCw className="w-5 h-5 animate-spin" />
        </div>
        <div className="text-center space-y-1">
          <p className={`text-sm font-semibold ${t.textPrimary}`}>Loading Control Center</p>
          <p className={`text-xs ${t.textSecondary}`}>Verifying operator session and syncing platform metrics...</p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className={`min-h-screen ${t.canvas} flex flex-col items-center justify-center p-6 text-center`}>
        <div className={`max-w-md w-full rounded-2xl border p-8 space-y-5 ${t.card}`}>
          <div className="w-12 h-12 rounded-2xl bg-[#800020]/10 border border-[#800020]/20 text-[#800020] flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className={`text-xl font-bold tracking-tight ${t.textPrimary}`}>Operator Authorization Required</h2>
            <p className={`text-sm leading-relaxed ${t.textSecondary}`}>
              {error || "Sign in with an authorized Platform Superadmin account to access the NzoAI Control Center."}
            </p>
          </div>
          <div className="pt-1 flex flex-col gap-2.5">
            <Button
              className="w-full h-10 bg-[#800020] hover:bg-[#68001a] text-white font-semibold rounded-xl shadow-md shadow-[#800020]/15 cursor-pointer"
              onClick={() => {
                window.location.href = "/superadmin-login";
              }}
            >
              Sign In to Control Center
            </Button>
            <Button
              variant="ghost"
              className={`w-full h-10 rounded-xl cursor-pointer ${t.ghostBtn}`}
              onClick={() => {
                window.location.href = "/";
              }}
            >
              Return Home
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const dbHealthy = systemStatus?.services?.neon?.postgres?.connected !== false;
  const dbLatency = systemStatus?.services?.neon?.postgres?.latencyMs;
  const activeModelsCount = modelsList.filter((m) => m.isActive !== false).length;

  const SidebarContent = (
    <div className="flex flex-col h-full select-none">
      {/* Brand Header */}
      <div className={`h-16 px-5 border-b flex items-center justify-between shrink-0 ${isDark ? "border-zinc-800/80" : "border-zinc-200/80"}`}>
        <Link to="/" className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#800020] to-[#a31238] text-white flex items-center justify-center font-black text-sm shadow-sm shadow-[#800020]/25">
            N
          </div>
          <div className="leading-none">
            <span className={`font-extrabold text-base tracking-tight block ${t.textPrimary}`}>NzoAI</span>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#800020] dark:text-rose-400">
              Control Plane
            </span>
          </div>
        </Link>
        <button
          onClick={() => setMobileNavOpen(false)}
          className={`lg:hidden p-1.5 rounded-lg ${t.ghostBtn}`}
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation Rail */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div className="space-y-1">
          <p className={`px-3 pb-1.5 text-[10px] font-bold uppercase tracking-wider ${t.textMuted}`}>
            Platform Management
          </p>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileNavOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-all cursor-pointer ${
                  active
                    ? "bg-[#800020] text-white shadow-sm shadow-[#800020]/20"
                    : isDark
                    ? "text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-100"
                    : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? "text-white" : "opacity-80"}`} />
                  <div className="truncate">
                    <span className="block text-xs font-semibold leading-tight truncate">{item.label}</span>
                    <span
                      className={`block text-[10px] truncate mt-0.5 ${
                        active ? "text-rose-100/85" : t.textMuted
                      }`}
                    >
                      {item.sub}
                    </span>
                  </div>
                </div>
                {typeof item.count === "number" && (
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-full tabular-nums shrink-0 ${
                      active
                        ? "bg-white/20 text-white"
                        : isDark
                        ? "bg-zinc-800 text-zinc-300"
                        : "bg-zinc-100 text-zinc-700"
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Live Health Mini-Card */}
        <div className={`mx-1 p-3.5 rounded-xl border space-y-2.5 ${t.subcard}`}>
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-semibold ${t.textPrimary}`}>System Status</span>
            <span
              className={`inline-flex items-center gap-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                dbHealthy
                  ? isDark
                    ? "bg-emerald-500/15 text-emerald-300"
                    : "bg-emerald-50 text-emerald-700"
                  : "bg-amber-500/15 text-amber-500"
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${dbHealthy ? "bg-emerald-500 animate-pulse" : "bg-amber-500"}`} />
              {dbHealthy ? "Operational" : "Degraded"}
            </span>
          </div>
          <div className={`text-[11px] space-y-1 ${t.textSecondary}`}>
            <div className="flex items-center justify-between">
              <span>Postgres Latency</span>
              <span className="font-mono font-semibold">{dbLatency != null ? `${dbLatency}ms` : "Connected"}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Release</span>
              <span className="font-mono">{data?.platformSettings?.version || "2.5.0"}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Operator Footer */}
      <div className={`p-3 border-t space-y-2 ${isDark ? "border-zinc-800/80" : "border-zinc-200/80"}`}>
        <div className={`px-3 py-2 rounded-xl border flex items-center gap-2.5 ${t.subcard}`}>
          <div className="w-7 h-7 rounded-lg bg-[#800020]/15 text-[#800020] dark:text-rose-300 flex items-center justify-center font-bold text-xs shrink-0">
            <Crown className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className={`text-xs font-semibold truncate ${t.textPrimary}`}>Superadmin</p>
            <p className={`text-[10px] font-mono truncate ${t.textSecondary}`}>
              {data?.superadmin || "operator@nzoai.com"}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <Link
            to="/admin/overview"
            className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors ${
              isDark
                ? "border-zinc-800 text-zinc-300 hover:bg-zinc-800"
                : "border-zinc-200 text-zinc-700 hover:bg-zinc-100"
            }`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Workspace</span>
          </Link>
          <button
            type="button"
            onClick={() => signOut({ fetchOptions: { onSuccess: () => { window.location.href = "/superadmin-login"; } } })}
            className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              isDark
                ? "border-zinc-800 text-zinc-400 hover:text-rose-300 hover:bg-rose-950/30"
                : "border-zinc-200 text-zinc-600 hover:text-rose-700 hover:bg-rose-50"
            }`}
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className={`min-h-screen font-sans transition-colors duration-200 ${t.canvas}`}>
      {/* Mobile Slide-Over Sidebar */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className={`fixed inset-0 ${t.modalOverlay}`} onClick={() => setMobileNavOpen(false)} />
          <aside className={`relative w-72 max-w-[85vw] h-full border-r z-10 ${t.sidebar}`}>{SidebarContent}</aside>
        </div>
      )}

      {/* Desktop Fixed Left Sidebar */}
      <aside className={`hidden lg:block lg:fixed lg:inset-y-0 lg:left-0 lg:w-64 border-r z-30 ${t.sidebar}`}>
        {SidebarContent}
      </aside>

      {/* Main Content Area */}
      <div className="lg:pl-64 flex flex-col min-h-screen">
        {/* Sticky Glass Topbar */}
        <header className={`sticky top-0 z-20 h-16 border-b backdrop-blur-md px-4 sm:px-8 flex items-center justify-between gap-4 ${t.topbar}`}>
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className={`lg:hidden p-2 rounded-xl border ${
                isDark ? "border-zinc-800 text-zinc-300" : "border-zinc-200 text-zinc-700"
              }`}
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="truncate">
              <div className="flex items-center gap-2">
                <span className={`text-sm font-bold tracking-tight truncate ${t.textPrimary}`}>
                  {navItems.find((n) => n.id === activeTab)?.label}
                </span>
                <span
                  className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                    isDark
                      ? "bg-[#800020]/25 text-rose-200 border-rose-500/30"
                      : "bg-[#800020]/8 text-[#800020] border-[#800020]/20"
                  }`}
                >
                  <ShieldCheck className="w-3 h-3" />
                  Global Operator
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className={`h-9 w-9 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                isDark
                  ? "border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white hover:bg-zinc-800"
                  : "border-zinc-200 bg-white text-zinc-600 hover:text-zinc-950 hover:bg-zinc-50"
              }`}
              title={isDark ? "Switch to Daylight theme" : "Switch to Obsidian Dark theme"}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <Button
              size="sm"
              variant="outline"
              onClick={() => fetchData(true)}
              disabled={refreshing}
              className={`h-9 rounded-xl text-xs font-medium gap-1.5 cursor-pointer ${
                isDark
                  ? "border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-200"
                  : "border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700"
              }`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Sync</span>
            </Button>

            <Button
              size="sm"
              onClick={() => {
                if (activeTab === "organizations") setIsCreatingOrg(true);
                else if (activeTab === "users") setIsCreatingUser(true);
                else openAddModel();
              }}
              className="h-9 rounded-xl bg-[#800020] hover:bg-[#68001a] text-white font-semibold text-xs px-3.5 gap-1.5 shadow-sm shadow-[#800020]/20 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>
                {activeTab === "organizations"
                  ? "New Workspace"
                  : activeTab === "users"
                  ? "New User"
                  : "Add AI Model"}
              </span>
            </Button>
          </div>
        </header>

        {/* Mobile Quick Pill Tabs */}
        <div className={`lg:hidden border-b px-4 py-2.5 flex items-center gap-1.5 overflow-x-auto ${isDark ? "border-zinc-800/80 bg-[#0E0E11]" : "border-zinc-200/80 bg-white"}`}>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-all ${
                  active
                    ? "bg-[#800020] text-white"
                    : isDark
                    ? "text-zinc-400 bg-zinc-900"
                    : "text-zinc-600 bg-zinc-100"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Page Container */}
        <main className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 sm:space-y-8">
          {/* Executive KPI Bento Strip */}
          <section className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3 sm:gap-4">
            {[
              {
                label: "Workspaces",
                value: data?.metrics?.organizationsCount ?? organizations.length,
                sub: `${data?.metrics?.subscriptionsCount ?? 0} active plans`,
                icon: Building2,
                accent: isDark ? "bg-violet-500/15 text-violet-300" : "bg-violet-50 text-violet-700",
                targetTab: "organizations" as ActiveTab,
              },
              {
                label: "Platform Users",
                value: data?.metrics?.usersCount ?? users.length,
                sub: "Operators & members",
                icon: Users,
                accent: isDark ? "bg-sky-500/15 text-sky-300" : "bg-sky-50 text-sky-700",
                targetTab: "users" as ActiveTab,
              },
              {
                label: "Chatbots Fleet",
                value: data?.metrics?.chatbotsCount ?? chatbots.length,
                sub: "Live tenant agents",
                icon: Bot,
                accent: isDark ? "bg-[#800020]/30 text-rose-300" : "bg-[#800020]/10 text-[#800020]",
                targetTab: "chatbots" as ActiveTab,
              },
              {
                label: "Conversations",
                value: data?.metrics?.conversationsCount ?? 0,
                sub: "Total threads handled",
                icon: MessageSquare,
                accent: isDark ? "bg-emerald-500/15 text-emerald-300" : "bg-emerald-50 text-emerald-700",
                targetTab: "chatbots" as ActiveTab,
              },
              {
                label: "AI Model Stack",
                value: `${activeModelsCount}/${modelsList.length}`,
                sub: "Active engines enabled",
                icon: Cpu,
                accent: isDark ? "bg-amber-500/15 text-amber-300" : "bg-amber-50 text-amber-700",
                targetTab: "models" as ActiveTab,
              },
            ].map((kpi) => {
              const Icon = kpi.icon;
              const isFocused = activeTab === kpi.targetTab;
              return (
                <button
                  key={kpi.label}
                  type="button"
                  onClick={() => setActiveTab(kpi.targetTab)}
                  className={`text-left p-4 sm:p-5 rounded-2xl border transition-all cursor-pointer group ${t.card} ${t.cardHover} ${
                    isFocused ? "ring-1 ring-[#800020]/35" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-xs font-semibold ${t.textSecondary}`}>{kpi.label}</span>
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105 ${kpi.accent}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                  </div>
                  <p className={`text-2xl sm:text-[26px] font-extrabold tracking-tight tabular-nums mt-2.5 ${t.textPrimary}`}>
                    {kpi.value}
                  </p>
                  <p className={`text-[11px] mt-0.5 truncate ${t.textMuted}`}>{kpi.sub}</p>
                </button>
              );
            })}
          </section>

          {/* Active Section Header */}
          <div className="space-y-1">
            <h1 className={`text-xl sm:text-2xl font-extrabold tracking-tight ${t.textPrimary}`}>
              {sectionHeaderMeta[activeTab].title}
            </h1>
            <p className={`text-xs sm:text-sm max-w-3xl leading-relaxed ${t.textSecondary}`}>
              {sectionHeaderMeta[activeTab].subtitle}
            </p>
          </div>

          {/* =====================================================================
              SECTION 1: AI MODEL STACK
              ===================================================================== */}
          {activeTab === "models" && (
            <div className="space-y-5">
              {/* Toolbar */}
              <div className={`p-3.5 sm:p-4 rounded-2xl border flex flex-col md:flex-row md:items-center justify-between gap-3 ${t.card}`}>
                <div className="relative flex-1 max-w-md">
                  <Search className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${t.textMuted}`} />
                  <Input
                    value={modelSearch}
                    onChange={(e) => setModelSearch(e.target.value)}
                    placeholder="Search models by brand name, ID, or provider..."
                    className={`pl-9 h-9 text-xs rounded-xl ${t.input}`}
                  />
                </div>

                <div className="flex items-center gap-2 overflow-x-auto">
                  <div className={`inline-flex items-center p-1 rounded-xl border text-xs font-medium ${t.pillBar}`}>
                    {[
                      { id: "all", label: "All" },
                      { id: "openai", label: "OpenAI" },
                      { id: "google", label: "Google" },
                      { id: "anthropic", label: "Anthropic" },
                      { id: "custom", label: "Custom" },
                    ].map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setModelProviderFilter(p.id)}
                        className={`px-3 py-1 rounded-lg transition-all cursor-pointer shrink-0 ${
                          modelProviderFilter === p.id ? t.pillActive : t.pillInactive
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Model Cards Grid */}
              {filteredModels.length === 0 ? (
                <div className={`p-12 rounded-2xl border text-center space-y-3 ${t.card}`}>
                  <Cpu className={`w-8 h-8 mx-auto ${t.textMuted}`} />
                  <p className={`text-sm font-semibold ${t.textPrimary}`}>No matching AI models</p>
                  <p className={`text-xs ${t.textSecondary}`}>Try clearing your search filter or add a new model to the stack.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filteredModels.map((model) => {
                    const isDefault = Boolean(model.isDefault);
                    const isActive = model.isActive !== false;
                    const hasCustomKey = Boolean(model.hasCustomApiKey || model.apiKey);

                    return (
                      <div
                        key={model.id}
                        className={`rounded-2xl border p-5 flex flex-col justify-between gap-5 transition-all relative overflow-hidden ${t.card} ${t.cardHover} ${
                          isDefault
                            ? "ring-1 ring-[#800020]/45"
                            : !isActive
                            ? "opacity-65"
                            : ""
                        }`}
                      >
                        {isDefault && (
                          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#800020] via-rose-600 to-[#800020]" />
                        )}

                        <div className="space-y-3.5">
                          {/* Card Header */}
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className={`font-bold text-base tracking-tight truncate ${t.textPrimary}`}>
                                  {model.displayName}
                                </h3>
                                {isDefault && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#800020] text-white">
                                    <Star className="w-2.5 h-2.5 fill-current" />
                                    Default
                                  </span>
                                )}
                              </div>
                              <p className={`text-xs font-mono mt-0.5 truncate ${t.textMuted}`}>{model.id}</p>
                            </div>

                            <span
                              className={`text-[10px] uppercase font-bold tracking-wider px-2.5 py-1 rounded-lg border shrink-0 ${getProviderStyle(
                                model.provider,
                                isDark
                              )}`}
                            >
                              {model.provider}
                            </span>
                          </div>

                          {/* Description */}
                          <p className={`text-xs leading-relaxed line-clamp-2 min-h-[36px] ${t.textSecondary}`}>
                            {model.description}
                          </p>

                          {/* Meta Chips */}
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            {model.badge && (
                              <span className={`text-[11px] font-medium px-2.5 py-0.5 rounded-md border ${t.subcard} ${t.textSecondary}`}>
                                {model.badge}
                              </span>
                            )}
                            <span className={`text-[11px] font-mono px-2 py-0.5 rounded-md border ${t.subcard} ${t.textSecondary}`}>
                              temp {((model.temperature ?? 70) / 100).toFixed(2)}
                            </span>
                            <span className={`text-[11px] font-medium capitalize px-2 py-0.5 rounded-md border ${t.subcard} ${t.textSecondary}`}>
                              tier: {model.tierRequired || "all"}
                            </span>
                            {hasCustomKey && (
                              <span
                                className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                                  isDark
                                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                                    : "bg-emerald-50 border-emerald-200 text-emerald-700"
                                }`}
                              >
                                <Key className="w-3 h-3" />
                                Encrypted Key
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Card Footer */}
                        <div className={`pt-3.5 border-t flex items-center justify-between gap-2 ${isDark ? "border-zinc-800/80" : "border-zinc-100"}`}>
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => handleToggleModelActive(model)}
                              className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                                isActive
                                  ? isDark
                                    ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                                    : "bg-emerald-50 border-emerald-200 text-emerald-700"
                                  : isDark
                                  ? "bg-zinc-900 border-zinc-800 text-zinc-400"
                                  : "bg-zinc-100 border-zinc-200 text-zinc-500"
                              }`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${isActive ? "bg-emerald-500" : "bg-zinc-400"}`} />
                              {isActive ? "Enabled" : "Disabled"}
                            </button>

                            {!isDefault && isActive && (
                              <button
                                type="button"
                                onClick={() => handleSetModelDefault(model)}
                                className={`text-xs font-medium transition-colors cursor-pointer ${t.textSecondary} hover:text-[#800020]`}
                              >
                                Make Default
                              </button>
                            )}
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModel(model)}
                              className={`p-2 rounded-lg transition-colors cursor-pointer ${t.ghostBtn}`}
                              title="Edit model"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteModel(model)}
                              className={`p-2 rounded-lg transition-colors cursor-pointer ${
                                isDark
                                  ? "text-zinc-400 hover:text-rose-400 hover:bg-rose-950/40"
                                  : "text-zinc-400 hover:text-rose-600 hover:bg-rose-50"
                              }`}
                              title="Delete model"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* =====================================================================
              SECTION 2: WORKSPACES (ORGANIZATIONS)
              ===================================================================== */}
          {activeTab === "organizations" && (
            <div className="space-y-4">
              {/* Filter Bar */}
              <div className={`p-3.5 sm:p-4 rounded-2xl border flex flex-col md:flex-row md:items-center justify-between gap-3 ${t.card}`}>
                <div className="relative flex-1 max-w-md">
                  <Search className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${t.textMuted}`} />
                  <Input
                    value={orgSearch}
                    onChange={(e) => setOrgSearch(e.target.value)}
                    placeholder="Search workspaces by name, slug, or ID..."
                    className={`pl-9 h-9 text-xs rounded-xl ${t.input}`}
                  />
                </div>

                <div className="flex items-center gap-2 overflow-x-auto">
                  <div className={`inline-flex items-center p-1 rounded-xl border text-xs font-medium ${t.pillBar}`}>
                    {[
                      { id: "all", label: "All Tiers" },
                      { id: "starter", label: "Starter" },
                      { id: "growth", label: "Growth" },
                      { id: "pro", label: "Pro" },
                      { id: "enterprise", label: "Enterprise" },
                    ].map((tier) => (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={() => setOrgPlanFilter(tier.id)}
                        className={`px-3 py-1 rounded-lg transition-all cursor-pointer shrink-0 ${
                          orgPlanFilter === tier.id ? t.pillActive : t.pillInactive
                        }`}
                      >
                        {tier.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Mobile Stacked Cards (< md) */}
              <div className="grid grid-cols-1 gap-3 md:hidden">
                {filteredOrgs.map((org: any) => {
                  const resolvedPlan = org.planTier || org.plan || "starter";
                  return (
                    <div key={org.id} className={`p-4 rounded-2xl border space-y-3.5 ${t.card}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#800020]/15 to-rose-500/10 border border-[#800020]/20 text-[#800020] dark:text-rose-300 font-bold flex items-center justify-center text-sm shrink-0">
                            {(org.name?.[0] || "W").toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className={`font-bold text-sm truncate ${t.textPrimary}`}>{org.name}</p>
                            <p className={`text-[11px] font-mono truncate ${t.textMuted}`}>/{org.slug || "workspace"}</p>
                          </div>
                        </div>
                        <span className={`text-[10px] uppercase font-bold px-2.5 py-0.5 rounded-full border ${getPlanBadgeStyle(resolvedPlan, isDark)}`}>
                          {resolvedPlan}
                        </span>
                      </div>

                      <div className={`flex items-center justify-between text-xs pt-2 border-t ${isDark ? "border-zinc-800" : "border-zinc-100"}`}>
                        <span className={t.textSecondary}>{org.chatbotCount ?? 1} chatbot(s)</span>
                        <div className="flex items-center gap-1.5">
                          <Button size="sm" variant="ghost" onClick={() => openManageFeatures(org)} className={`h-8 text-xs ${t.ghostBtn}`}>
                            <Sliders className="w-3.5 h-3.5 mr-1" />
                            Flags
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setEditingOrg(org);
                              setEditOrgName(org.name);
                              setEditOrgSlug(org.slug || "");
                              setEditOrgTier(resolvedPlan);
                              setEditOrgCredits(0);
                            }}
                            className={`h-8 text-xs ${t.ghostBtn}`}
                          >
                            <Edit2 className="w-3.5 h-3.5 mr-1" />
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleDeleteOrganization(org.id, org.name)}
                            className="h-8 text-xs text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Data Table (md+) */}
              <div className={`hidden md:block rounded-2xl border overflow-hidden ${t.card}`}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className={`border-b text-[11px] font-semibold uppercase tracking-wider ${t.tableHead}`}>
                      <tr>
                        <th className="py-3.5 px-5">Workspace</th>
                        <th className="py-3.5 px-4">Plan Tier</th>
                        <th className="py-3.5 px-4">Chatbots</th>
                        <th className="py-3.5 px-4">Created</th>
                        <th className="py-3.5 px-5 text-right">Controls</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y text-xs ${t.tableDivide}`}>
                      {filteredOrgs.map((org: any) => {
                        const resolvedPlan = org.planTier || org.plan || "starter";
                        return (
                          <tr key={org.id} className={`transition-colors ${t.rowHover}`}>
                            <td className="py-3.5 px-5">
                              <div className="flex items-center gap-3.5">
                                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#800020]/15 to-rose-500/10 border border-[#800020]/20 text-[#800020] dark:text-rose-300 font-bold flex items-center justify-center text-sm shrink-0">
                                  {(org.name?.[0] || "W").toUpperCase()}
                                </div>
                                <div className="min-w-0">
                                  <div className={`font-bold text-sm ${t.textPrimary}`}>{org.name}</div>
                                  <div className={`flex items-center gap-2 text-[11px] font-mono ${t.textMuted}`}>
                                    <span>/{org.slug || "no-slug"}</span>
                                    <span>•</span>
                                    <button
                                      type="button"
                                      onClick={() => copyToClipboard(org.id)}
                                      className="inline-flex items-center gap-1 hover:text-[#800020] transition-colors cursor-pointer"
                                      title="Copy Workspace ID"
                                    >
                                      <span>{org.id.slice(0, 12)}...</span>
                                      {copiedId === org.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="py-3.5 px-4">
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wide border ${getPlanBadgeStyle(
                                  resolvedPlan,
                                  isDark
                                )}`}
                              >
                                {resolvedPlan}
                              </span>
                            </td>

                            <td className="py-3.5 px-4">
                              <span className={`inline-flex items-center gap-1.5 font-semibold ${t.textSecondary}`}>
                                <Bot className="w-3.5 h-3.5 opacity-70" />
                                {org.chatbotCount ?? 1}
                              </span>
                            </td>

                            <td className={`py-3.5 px-4 ${t.textSecondary}`}>
                              {org.createdAt ? new Date(org.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "—"}
                            </td>

                            <td className="py-3.5 px-5 text-right">
                              <div className="inline-flex items-center justify-end gap-1">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => openManageFeatures(org)}
                                  className={`h-8 rounded-lg text-xs font-medium gap-1.5 cursor-pointer ${t.ghostBtn}`}
                                >
                                  <Sliders className="w-3.5 h-3.5" />
                                  <span>Feature Flags</span>
                                </Button>

                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => {
                                    setEditingOrg(org);
                                    setEditOrgName(org.name);
                                    setEditOrgSlug(org.slug || "");
                                    setEditOrgTier(resolvedPlan);
                                    setEditOrgCredits(0);
                                  }}
                                  className={`h-8 rounded-lg text-xs font-medium gap-1.5 cursor-pointer ${t.ghostBtn}`}
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                  <span>Edit</span>
                                </Button>

                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => handleDeleteOrganization(org.id, org.name)}
                                  className={`h-8 rounded-lg text-xs font-medium cursor-pointer ${
                                    isDark
                                      ? "text-zinc-400 hover:text-rose-400 hover:bg-rose-950/40"
                                      : "text-zinc-400 hover:text-rose-600 hover:bg-rose-50"
                                  }`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =====================================================================
              SECTION 3: PLATFORM USERS & IMPERSONATION
              ===================================================================== */}
          {activeTab === "users" && (
            <div className="space-y-4">
              {/* Filter Bar */}
              <div className={`p-3.5 sm:p-4 rounded-2xl border flex flex-col md:flex-row md:items-center justify-between gap-3 ${t.card}`}>
                <div className="relative flex-1 max-w-md">
                  <Search className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${t.textMuted}`} />
                  <Input
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search users by name, email, or workspace..."
                    className={`pl-9 h-9 text-xs rounded-xl ${t.input}`}
                  />
                </div>

                <div className={`inline-flex items-center p-1 rounded-xl border text-xs font-medium self-start ${t.pillBar}`}>
                  {[
                    { id: "all", label: "All Users" },
                    { id: "superadmin", label: "Superadmins" },
                    { id: "user", label: "Workspace Users" },
                  ].map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setUserRoleFilter(r.id)}
                      className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                        userRoleFilter === r.id ? t.pillActive : t.pillInactive
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Mobile Stacked Cards (< md) */}
              <div className="grid grid-cols-1 gap-3 md:hidden">
                {filteredUsers.map((u: any) => {
                  const isSelf = u.email?.toLowerCase() === data?.superadmin?.toLowerCase();
                  return (
                    <div key={u.id} className={`p-4 rounded-2xl border space-y-3.5 ${t.card}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`w-10 h-10 rounded-xl font-bold flex items-center justify-center text-sm shrink-0 ${
                            isDark ? "bg-sky-500/15 text-sky-300" : "bg-sky-50 text-sky-700 border border-sky-200"
                          }`}>
                            {(u.name?.[0] || "U").toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className={`font-bold text-sm truncate ${t.textPrimary}`}>{u.name}</p>
                            <p className={`text-xs font-mono truncate ${t.textSecondary}`}>{u.email}</p>
                          </div>
                        </div>
                        <span className={`text-[10px] uppercase font-bold px-2.5 py-0.5 rounded-full border ${
                          u.role === "superadmin"
                            ? isDark
                              ? "bg-[#800020]/30 text-rose-200 border-rose-500/40"
                              : "bg-[#800020]/10 text-[#800020] border-[#800020]/25"
                            : isDark
                            ? "bg-zinc-800 text-zinc-300 border-zinc-700"
                            : "bg-zinc-100 text-zinc-700 border-zinc-200"
                        }`}>
                          {u.role || "user"}
                        </span>
                      </div>

                      <div className={`flex items-center justify-between pt-2.5 border-t text-xs ${isDark ? "border-zinc-800" : "border-zinc-100"}`}>
                        <span className={`truncate max-w-[140px] ${t.textSecondary}`}>
                          {u.organizationName || "No workspace"}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            onClick={() => handleImpersonateUser(u)}
                            className="h-8 text-xs bg-[#800020] hover:bg-[#68001a] text-white rounded-lg gap-1"
                          >
                            <LogIn className="w-3 h-3" />
                            Access
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setResettingUser(u);
                              setResetPasswordVal("");
                            }}
                            className={`h-8 text-xs ${t.ghostBtn}`}
                          >
                            <Key className="w-3.5 h-3.5" />
                          </Button>
                          {!isSelf && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleDeleteUser(u)}
                              className="h-8 text-xs text-rose-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table (md+) */}
              <div className={`hidden md:block rounded-2xl border overflow-hidden ${t.card}`}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className={`border-b text-[11px] font-semibold uppercase tracking-wider ${t.tableHead}`}>
                      <tr>
                        <th className="py-3.5 px-5">User</th>
                        <th className="py-3.5 px-4">Role</th>
                        <th className="py-3.5 px-4">Primary Workspace</th>
                        <th className="py-3.5 px-4">Joined</th>
                        <th className="py-3.5 px-5 text-right">Support & Security Actions</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y text-xs ${t.tableDivide}`}>
                      {filteredUsers.map((u: any) => {
                        const isSelf = u.email?.toLowerCase() === data?.superadmin?.toLowerCase();
                        return (
                          <tr key={u.id} className={`transition-colors ${t.rowHover}`}>
                            <td className="py-3.5 px-5">
                              <div className="flex items-center gap-3.5">
                                <div
                                  className={`w-9 h-9 rounded-xl font-bold flex items-center justify-center text-sm shrink-0 ${
                                    u.role === "superadmin"
                                      ? "bg-[#800020]/15 text-[#800020] dark:text-rose-300 border border-[#800020]/25"
                                      : isDark
                                      ? "bg-sky-500/15 text-sky-300 border border-sky-500/25"
                                      : "bg-sky-50 text-sky-700 border border-sky-200"
                                  }`}
                                >
                                  {(u.name?.[0] || "U").toUpperCase()}
                                </div>
                                <div>
                                  <div className={`font-bold text-sm flex items-center gap-2 ${t.textPrimary}`}>
                                    <span>{u.name}</span>
                                    {isSelf && (
                                      <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${t.subcard} ${t.textSecondary}`}>
                                        You
                                      </span>
                                    )}
                                  </div>
                                  <div className={`text-xs font-mono ${t.textSecondary}`}>{u.email}</div>
                                </div>
                              </div>
                            </td>

                            <td className="py-3.5 px-4">
                              <span
                                className={`inline-flex items-center gap-1 text-[10px] uppercase font-bold tracking-wide px-2.5 py-0.5 rounded-full border ${
                                  u.role === "superadmin"
                                    ? isDark
                                      ? "bg-[#800020]/30 text-rose-200 border-rose-500/40"
                                      : "bg-[#800020]/10 text-[#800020] border-[#800020]/25"
                                    : isDark
                                    ? "bg-zinc-800 text-zinc-300 border-zinc-700"
                                    : "bg-zinc-100 text-zinc-700 border-zinc-200"
                                }`}
                              >
                                {u.role === "superadmin" && <Crown className="w-2.5 h-2.5" />}
                                {u.role || "user"}
                              </span>
                            </td>

                            <td className="py-3.5 px-4">
                              {u.organizationName ? (
                                <span className={`font-medium ${t.textPrimary}`}>{u.organizationName}</span>
                              ) : (
                                <span className={t.textMuted}>Unassigned</span>
                              )}
                            </td>

                            <td className={`py-3.5 px-4 ${t.textSecondary}`}>
                              {u.createdAt ? new Date(u.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "—"}
                            </td>

                            <td className="py-3.5 px-5 text-right">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleImpersonateUser(u)}
                                  className={`h-8 rounded-lg text-xs font-semibold gap-1.5 cursor-pointer ${
                                    isDark
                                      ? "border-zinc-700 bg-zinc-800/90 hover:bg-[#800020] hover:border-[#800020] text-zinc-100"
                                      : "border-zinc-200 bg-white hover:bg-[#800020] hover:text-white hover:border-[#800020] text-zinc-800"
                                  }`}
                                  title="Start audited 1-hour support session"
                                >
                                  <LogIn className="w-3.5 h-3.5" />
                                  <span>Impersonate</span>
                                </Button>

                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => {
                                    setResettingUser(u);
                                    setResetPasswordVal("");
                                  }}
                                  className={`h-8 rounded-lg text-xs font-medium gap-1 cursor-pointer ${t.ghostBtn}`}
                                >
                                  <Key className="w-3.5 h-3.5" />
                                  <span>Password</span>
                                </Button>

                                {!isSelf && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => handleDeleteUser(u)}
                                    className={`h-8 rounded-lg text-xs cursor-pointer ${
                                      isDark
                                        ? "text-zinc-400 hover:text-rose-400 hover:bg-rose-950/40"
                                        : "text-zinc-400 hover:text-rose-600 hover:bg-rose-50"
                                    }`}
                                    title="Delete user"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =====================================================================
              SECTION 4: DEPLOYED CHATBOTS FLEET
              ===================================================================== */}
          {activeTab === "chatbots" && (
            <div className="space-y-4">
              <div className={`p-3.5 sm:p-4 rounded-2xl border flex items-center justify-between gap-3 ${t.card}`}>
                <div className="relative flex-1 max-w-md">
                  <Search className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${t.textMuted}`} />
                  <Input
                    value={botSearch}
                    onChange={(e) => setBotSearch(e.target.value)}
                    placeholder="Filter chatbots by name, workspace, model, or embed token..."
                    className={`pl-9 h-9 text-xs rounded-xl ${t.input}`}
                  />
                </div>
                <span className={`text-xs font-medium hidden sm:inline ${t.textSecondary}`}>
                  Showing {filteredBots.length} of {chatbots.length} agents
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredBots.map((bot: any) => (
                  <div key={bot.id} className={`p-5 rounded-2xl border flex flex-col justify-between gap-4 transition-all ${t.card} ${t.cardHover}`}>
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="w-10 h-10 rounded-xl text-white font-bold flex items-center justify-center text-sm shrink-0 shadow-xs"
                            style={{ backgroundColor: bot.primaryColor || "#800020" }}
                          >
                            {(bot.name?.[0] || "B").toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <h3 className={`font-bold text-sm truncate ${t.textPrimary}`}>{bot.name}</h3>
                            <p className={`text-xs truncate ${t.textSecondary}`}>{bot.organizationName}</p>
                          </div>
                        </div>

                        <span
                          className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border shrink-0 ${
                            bot.trainingStatus === "completed"
                              ? isDark
                                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                : "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : bot.trainingStatus === "failed"
                              ? "bg-rose-500/15 text-rose-500 border-rose-500/30"
                              : isDark
                              ? "bg-zinc-800 text-zinc-300 border-zinc-700"
                              : "bg-zinc-100 text-zinc-600 border-zinc-200"
                          }`}
                        >
                          {bot.trainingStatus || "idle"}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className={`px-2 py-0.5 rounded-md border font-mono ${t.subcard} ${t.textSecondary}`}>
                          {bot.model || "gpt-6-luna"}
                        </span>
                        <span className={`px-2 py-0.5 rounded-md border ${t.subcard} ${t.textSecondary}`}>
                          {bot.sourcesCount ?? 0} sources
                        </span>
                        <span className={`px-2 py-0.5 rounded-md border font-mono ${t.subcard} ${t.textMuted}`}>
                          {bot.embedToken}
                        </span>
                      </div>
                    </div>

                    <div className={`pt-3 border-t flex items-center justify-between ${isDark ? "border-zinc-800" : "border-zinc-100"}`}>
                      <a
                        href={`/talk/${bot.embedToken}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#800020] dark:text-rose-400 hover:underline"
                      >
                        <span>Open Live Widget</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>

                      <button
                        type="button"
                        onClick={() => handleDeleteChatbot(bot)}
                        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                          isDark
                            ? "text-zinc-400 hover:text-rose-400 hover:bg-rose-950/40"
                            : "text-zinc-400 hover:text-rose-600 hover:bg-rose-50"
                        }`}
                        title="Delete chatbot"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* =====================================================================
              SECTION 5: INFRASTRUCTURE TELEMETRY & SECRETS
              ===================================================================== */}
          {activeTab === "telemetry" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Live Service Diagnostics (7 cols) */}
              <div className={`lg:col-span-7 rounded-2xl border p-5 sm:p-6 space-y-5 ${t.card}`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                      <Activity className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className={`text-sm font-bold ${t.textPrimary}`}>Live Service Subsystems</h3>
                      <p className={`text-xs ${t.textSecondary}`}>Real-time probes from /api/system-status</p>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  {[
                    {
                      name: "Neon Serverless PostgreSQL + pgvector",
                      detail: systemStatus?.services?.neon?.postgres?.pgvectorEnabled
                        ? `pgvector active • ${dbLatency != null ? `${dbLatency}ms query latency` : "Healthy pool"}`
                        : dbHealthy
                        ? "Database connected"
                        : systemStatus?.services?.neon?.postgres?.error || "Connection degraded",
                      ok: dbHealthy,
                      badge: dbHealthy ? "Connected" : "Degraded",
                      icon: Database,
                    },
                    {
                      name: "Realtime Human Escalation Transport",
                      detail: systemStatus?.services?.server?.reachable
                        ? "Dedicated WebSocket server + Vercel fallback active"
                        : "Vercel-native serverless /api/chat/live transport active",
                      ok: true,
                      badge: systemStatus?.services?.server?.reachable ? "WebSocket + HTTP" : "Vercel Native",
                      icon: Radio,
                    },
                    {
                      name: "Redis Rate Limiter & Cache",
                      detail: systemStatus?.services?.redis?.connected
                        ? "Atomic Lua rate limiter & response cache connected"
                        : "Using bounded per-instance memory fallback (set REDIS_URL for global sync)",
                      ok: Boolean(systemStatus?.services?.redis?.connected || !systemStatus?.services?.redis?.configured),
                      badge: systemStatus?.services?.redis?.connected ? "Redis Live" : "Memory Fallback",
                      icon: Zap,
                    },
                    {
                      name: "Object Storage & Asset Proxy",
                      detail: systemStatus?.services?.neon?.objectStorage?.configured
                        ? `S3 bucket "${systemStatus.services.neon.objectStorage.bucket}" via /api/assets/*`
                        : "Direct PostgreSQL document ingestion active",
                      ok: true,
                      badge: systemStatus?.services?.neon?.objectStorage?.configured ? "S3 Active" : "Postgres Direct",
                      icon: HardDrive,
                    },
                    {
                      name: "AI Inference & Embedding Gateway",
                      detail: systemStatus?.services?.ai?.gatewayActive
                        ? "Routing via configured AI Gateway endpoint"
                        : "Direct provider SDK routing with AES-256-GCM custom key support",
                      ok: Boolean(data?.platformSettings?.openaiConfigured),
                      badge: data?.platformSettings?.openaiConfigured ? "Ready" : "Missing Key",
                      icon: Cpu,
                    },
                  ].map((svc) => {
                    const Icon = svc.icon;
                    return (
                      <div key={svc.name} className={`p-4 rounded-xl border flex items-center justify-between gap-4 ${t.subcard}`}>
                        <div className="flex items-start gap-3 min-w-0">
                          <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${svc.ok ? "text-emerald-500" : "text-amber-500"}`} />
                          <div className="min-w-0">
                            <p className={`text-xs font-bold ${t.textPrimary}`}>{svc.name}</p>
                            <p className={`text-[11px] mt-0.5 truncate ${t.textSecondary}`}>{svc.detail}</p>
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border shrink-0 ${
                            svc.ok
                              ? isDark
                                ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                                : "bg-emerald-50 border-emerald-200 text-emerald-700"
                              : "bg-amber-500/15 border-amber-500/30 text-amber-600"
                          }`}
                        >
                          {svc.badge}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Environment Secret Readiness Matrix (5 cols) */}
              <div className={`lg:col-span-5 rounded-2xl border p-5 sm:p-6 space-y-5 ${t.card}`}>
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-[#800020]/10 text-[#800020] dark:text-rose-300 flex items-center justify-center">
                    <Key className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className={`text-sm font-bold ${t.textPrimary}`}>Environment Secret Matrix</h3>
                    <p className={`text-xs ${t.textSecondary}`}>Zero-leak verification of Vercel runtime variables</p>
                  </div>
                </div>

                <div className="space-y-2.5 font-mono text-xs">
                  {[
                    { key: "DATABASE_URL", ok: data?.platformSettings?.databaseUrlConfigured, required: true },
                    { key: "BETTER_AUTH_SECRET", ok: data?.platformSettings?.betterAuthSecretConfigured, required: true },
                    { key: "OPENAI_API_KEY / GATEWAY", ok: data?.platformSettings?.openaiConfigured, required: true },
                    { key: "PAYSTACK_SECRET_KEY", ok: data?.platformSettings?.paystackConfigured, required: false },
                    { key: "REDIS_URL", ok: data?.platformSettings?.redisConfigured, required: false },
                    { key: "RESEND_API_KEY", ok: data?.platformSettings?.resendConfigured, required: false },
                    { key: "FIRECRAWL_API_KEY", ok: data?.platformSettings?.firecrawlConfigured, required: false },
                    { key: "AWS_ENDPOINT_URL_S3", ok: data?.platformSettings?.objectStorageConfigured, required: false },
                  ].map((item) => (
                    <div
                      key={item.key}
                      className={`px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-2 ${t.subcard}`}
                    >
                      <span className={`truncate ${t.textPrimary}`}>{item.key}</span>
                      <span
                        className={`text-[10px] font-sans font-bold uppercase px-2 py-0.5 rounded-md ${
                          item.ok
                            ? isDark
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-emerald-50 text-emerald-700"
                            : item.required
                            ? "bg-rose-500/15 text-rose-500"
                            : isDark
                            ? "bg-zinc-800 text-zinc-400"
                            : "bg-zinc-200/70 text-zinc-600"
                        }`}
                      >
                        {item.ok ? "Configured" : item.required ? "Missing" : "Optional"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Floating Feedback Toast */}
      {feedbackMsg && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md animate-in fade-in slide-in-from-bottom-3 duration-200">
          <div
            className={`px-4 py-3 rounded-2xl border shadow-xl flex items-center gap-3 text-xs font-medium ${
              feedbackMsg.type === "success"
                ? isDark
                  ? "bg-zinc-900 border-emerald-500/40 text-emerald-200"
                  : "bg-white border-emerald-200 text-zinc-900"
                : isDark
                ? "bg-zinc-900 border-rose-500/40 text-rose-200"
                : "bg-white border-rose-200 text-rose-900"
            }`}
          >
            {feedbackMsg.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
            )}
            <span className="leading-snug">{feedbackMsg.text}</span>
            <button onClick={() => setFeedbackMsg(null)} className="opacity-60 hover:opacity-100 ml-1 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 1: ADD / EDIT AI MODEL
          ===================================================================== */}
      {isAddingModel && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${t.modalOverlay}`}
          onClick={() => setIsAddingModel(false)}
        >
          <div
            className={`rounded-2xl border max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-2xl ${t.modalCard}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`px-6 py-4 border-b flex items-center justify-between sticky top-0 z-10 ${t.modalCard} ${isDark ? "border-zinc-800" : "border-zinc-100"}`}>
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#800020]/10 text-[#800020] dark:text-rose-300 flex items-center justify-center">
                  <Cpu className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm">
                    {editingModel ? `Edit ${editingModel.displayName}` : "Add Foundation AI Model"}
                  </h3>
                  <p className={`text-[11px] ${t.textSecondary}`}>Configure white-label branding, tier access, and credentials</p>
                </div>
              </div>
              <button onClick={() => setIsAddingModel(false)} className={`p-1.5 rounded-lg cursor-pointer ${t.ghostBtn}`}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveModel} className="p-6 space-y-4 text-xs">
              {!editingModel && (
                <div className={`p-3.5 rounded-xl border space-y-2 ${t.subcard}`}>
                  <label className={`font-semibold flex items-center gap-1.5 ${t.textPrimary}`}>
                    <Sparkles className="w-3.5 h-3.5 text-[#800020] dark:text-rose-400" />
                    <span>Quick 1-Click Model Presets</span>
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {MODEL_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyModelPreset(p)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-all cursor-pointer ${
                          modelFormId === p.id
                            ? "bg-[#800020] text-white border-[#800020]"
                            : isDark
                            ? "border-zinc-700 bg-zinc-900 hover:border-zinc-600 text-zinc-200"
                            : "border-zinc-200 bg-white hover:border-zinc-300 text-zinc-700"
                        }`}
                      >
                        {p.displayName}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className={`font-semibold ${t.textPrimary}`}>Technical Model ID</label>
                  <Input
                    value={modelFormId}
                    onChange={(e) => setModelFormId(e.target.value)}
                    placeholder="e.g. gemini-2.0-flash or gpt-4o"
                    className={`h-9 text-xs font-mono rounded-xl ${t.input}`}
                    required
                    disabled={!!editingModel}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className={`font-semibold ${t.textPrimary}`}>White-Label Display Name</label>
                  <Input
                    value={modelFormName}
                    onChange={(e) => setModelFormName(e.target.value)}
                    placeholder="e.g. NzoGem 3 Cool"
                    className={`h-9 text-xs rounded-xl ${t.input}`}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <label className={`font-semibold ${t.textPrimary}`}>Provider</label>
                  <select
                    value={modelFormProvider}
                    onChange={(e) => setModelFormProvider(e.target.value)}
                    className={`w-full h-9 px-3 rounded-xl border text-xs ${t.input}`}
                  >
                    <option value="openai">OpenAI</option>
                    <option value="google">Google Gemini</option>
                    <option value="anthropic">Anthropic Claude</option>
                    <option value="groq">Groq</option>
                    <option value="mistral">Mistral</option>
                    <option value="custom">DeepSeek / Custom</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className={`font-semibold ${t.textPrimary}`}>Category</label>
                  <select
                    value={modelFormCategory}
                    onChange={(e) => setModelFormCategory(e.target.value)}
                    className={`w-full h-9 px-3 rounded-xl border text-xs ${t.input}`}
                  >
                    <option value="fast">Ultra Fast</option>
                    <option value="balanced">Balanced</option>
                    <option value="reasoning">Deep Reasoning</option>
                    <option value="pro">Pro Multimodal</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className={`font-semibold ${t.textPrimary}`}>Badge Label</label>
                  <Input
                    value={modelFormBadge}
                    onChange={(e) => setModelFormBadge(e.target.value)}
                    placeholder="e.g. Popular"
                    className={`h-9 text-xs rounded-xl ${t.input}`}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className={`font-semibold ${t.textPrimary}`}>Tenant-Facing Description</label>
                <textarea
                  value={modelFormDesc}
                  onChange={(e) => setModelFormDesc(e.target.value)}
                  rows={2}
                  className={`w-full rounded-xl border p-3 text-xs focus:outline-hidden focus:ring-2 focus:ring-[#800020] ${t.input}`}
                  placeholder="Describe strengths, speed, and ideal support use cases..."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className={`font-semibold ${t.textPrimary}`}>Plan Tier Requirement</label>
                  <select
                    value={modelFormTier}
                    onChange={(e) => setModelFormTier(e.target.value)}
                    className={`w-full h-9 px-3 rounded-xl border text-xs ${t.input}`}
                  >
                    <option value="all">All Plans (Starter+)</option>
                    <option value="growth">Growth & Above</option>
                    <option value="pro">Professional & Above</option>
                    <option value="enterprise">Enterprise Only</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className={`font-semibold ${t.textPrimary}`}>Temperature</label>
                    <span className={`font-mono text-[11px] ${t.textSecondary}`}>{(modelFormTemp / 100).toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={modelFormTemp}
                    onChange={(e) => setModelFormTemp(Number(e.target.value))}
                    className="w-full accent-[#800020] h-9 cursor-pointer"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1.5">
                  <label className={`font-semibold ${t.textPrimary}`}>Custom API Key (AES-256 Encrypted)</label>
                  <Input
                    type="password"
                    value={modelFormApiKey}
                    onChange={(e) => setModelFormApiKey(e.target.value)}
                    placeholder="Optional — defaults to platform key"
                    className={`h-9 text-xs font-mono rounded-xl ${t.input}`}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className={`font-semibold ${t.textPrimary}`}>Custom Base Endpoint (Optional)</label>
                  <Input
                    value={modelFormEndpoint}
                    onChange={(e) => setModelFormEndpoint(e.target.value)}
                    placeholder="https://api.deepseek.com/v1"
                    className={`h-9 text-xs font-mono rounded-xl ${t.input}`}
                  />
                </div>
              </div>

              <div className={`pt-4 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${isDark ? "border-zinc-800" : "border-zinc-100"}`}>
                <label className="flex items-center gap-2 cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    checked={modelFormDefault}
                    onChange={(e) => setModelFormDefault(e.target.checked)}
                    className="rounded accent-[#800020]"
                  />
                  <span className={t.textSecondary}>Set as platform default model</span>
                </label>

                <div className="flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setIsAddingModel(false)}
                    className={`h-9 rounded-xl text-xs cursor-pointer ${t.ghostBtn}`}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={modelSaving}
                    className="h-9 rounded-xl px-4 text-xs bg-[#800020] hover:bg-[#68001a] text-white font-semibold cursor-pointer"
                  >
                    {modelSaving ? "Saving..." : editingModel ? "Save Changes" : "Add to Stack"}
                  </Button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 2: CREATE WORKSPACE
          ===================================================================== */}
      {isCreatingOrg && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${t.modalOverlay}`}
          onClick={() => setIsCreatingOrg(false)}
        >
          <div
            className={`rounded-2xl border max-w-md w-full shadow-2xl p-6 space-y-4 ${t.modalCard}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`flex items-center justify-between pb-3 border-b ${isDark ? "border-zinc-800" : "border-zinc-100"}`}>
              <h3 className="font-bold text-sm">Create Customer Workspace</h3>
              <button onClick={() => setIsCreatingOrg(false)} className={`p-1 rounded-lg cursor-pointer ${t.ghostBtn}`}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateOrganization} className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className={`font-semibold ${t.textPrimary}`}>Organization Name</label>
                <Input
                  value={newOrgName}
                  onChange={(e) => setNewOrgName(e.target.value)}
                  placeholder="e.g. Acme Global"
                  className={`h-9 text-xs rounded-xl ${t.input}`}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className={`font-semibold ${t.textPrimary}`}>URL Slug</label>
                <Input
                  value={newOrgSlug}
                  onChange={(e) => setNewOrgSlug(e.target.value)}
                  placeholder="acme-global"
                  className={`h-9 text-xs font-mono rounded-xl ${t.input}`}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className={`font-semibold ${t.textPrimary}`}>Plan Tier</label>
                  <select
                    value={newOrgTier}
                    onChange={(e) => setNewOrgTier(e.target.value)}
                    className={`w-full h-9 px-3 rounded-xl border text-xs ${t.input}`}
                  >
                    <option value="enterprise">Enterprise</option>
                    <option value="pro">Professional</option>
                    <option value="growth">Growth</option>
                    <option value="starter">Starter</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className={`font-semibold ${t.textPrimary}`}>Initial Credits</label>
                  <Input
                    type="number"
                    value={newOrgCredits}
                    onChange={(e) => setNewOrgCredits(Number(e.target.value))}
                    className={`h-9 text-xs rounded-xl ${t.input}`}
                  />
                </div>
              </div>
              <div className={`pt-3 border-t flex justify-end gap-2 ${isDark ? "border-zinc-800" : "border-zinc-100"}`}>
                <Button type="button" variant="ghost" size="sm" onClick={() => setIsCreatingOrg(false)} className={`h-9 rounded-xl text-xs cursor-pointer ${t.ghostBtn}`}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" className="h-9 rounded-xl px-4 text-xs bg-[#800020] hover:bg-[#68001a] text-white font-semibold cursor-pointer">
                  Create Workspace
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 3: EDIT WORKSPACE
          ===================================================================== */}
      {editingOrg && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${t.modalOverlay}`}
          onClick={() => setEditingOrg(null)}
        >
          <div
            className={`rounded-2xl border max-w-md w-full shadow-2xl p-6 space-y-4 ${t.modalCard}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`flex items-center justify-between pb-3 border-b ${isDark ? "border-zinc-800" : "border-zinc-100"}`}>
              <h3 className="font-bold text-sm">Edit Workspace: {editingOrg.name}</h3>
              <button onClick={() => setEditingOrg(null)} className={`p-1 rounded-lg cursor-pointer ${t.ghostBtn}`}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveOrganization} className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className={`font-semibold ${t.textPrimary}`}>Workspace Name</label>
                <Input
                  value={editOrgName}
                  onChange={(e) => setEditOrgName(e.target.value)}
                  className={`h-9 text-xs rounded-xl ${t.input}`}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className={`font-semibold ${t.textPrimary}`}>Slug</label>
                <Input
                  value={editOrgSlug}
                  onChange={(e) => setEditOrgSlug(e.target.value)}
                  className={`h-9 text-xs font-mono rounded-xl ${t.input}`}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className={`font-semibold ${t.textPrimary}`}>Plan Tier</label>
                  <select
                    value={editOrgTier}
                    onChange={(e) => setEditOrgTier(e.target.value)}
                    className={`w-full h-9 px-3 rounded-xl border text-xs ${t.input}`}
                  >
                    <option value="enterprise">Enterprise</option>
                    <option value="pro">Professional</option>
                    <option value="growth">Growth</option>
                    <option value="starter">Starter</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className={`font-semibold ${t.textPrimary}`}>Grant Bonus Credits</label>
                  <Input
                    type="number"
                    value={editOrgCredits}
                    onChange={(e) => setEditOrgCredits(Number(e.target.value))}
                    placeholder="0"
                    className={`h-9 text-xs rounded-xl ${t.input}`}
                  />
                </div>
              </div>
              <div className={`pt-3 border-t flex justify-end gap-2 ${isDark ? "border-zinc-800" : "border-zinc-100"}`}>
                <Button type="button" variant="ghost" size="sm" onClick={() => setEditingOrg(null)} className={`h-9 rounded-xl text-xs cursor-pointer ${t.ghostBtn}`}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" className="h-9 rounded-xl px-4 text-xs bg-[#800020] hover:bg-[#68001a] text-white font-semibold cursor-pointer">
                  Save Changes
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 4: WORKSPACE FEATURE FLAGS OVERRIDE
          ===================================================================== */}
      {managingFeaturesOrg && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${t.modalOverlay}`}
          onClick={() => setManagingFeaturesOrg(null)}
        >
          <div
            className={`rounded-2xl border max-w-md w-full shadow-2xl p-6 space-y-4 ${t.modalCard}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`flex items-center justify-between pb-3 border-b ${isDark ? "border-zinc-800" : "border-zinc-100"}`}>
              <div>
                <h3 className="font-bold text-sm">Feature Entitlements</h3>
                <p className={`text-[11px] ${t.textSecondary}`}>{managingFeaturesOrg.name}</p>
              </div>
              <button onClick={() => setManagingFeaturesOrg(null)} className={`p-1 rounded-lg cursor-pointer ${t.ghostBtn}`}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveOrgFeatures} className="space-y-3 text-xs">
              {[
                {
                  key: "allowWebsiteCrawl" as const,
                  title: "Recursive Website Crawling",
                  desc: "Permit multi-page Firecrawl indexing regardless of base plan",
                },
                {
                  key: "allowCustomBranding" as const,
                  title: "White-Label Widget Branding",
                  desc: "Allow hiding 'Powered by NzoAI' badge on embedded widgets",
                },
                {
                  key: "allowLiveEscalation" as const,
                  title: "Realtime Human Escalation",
                  desc: "Enable instant agent takeover and email escalation alerts",
                },
                {
                  key: "allowDocumentUploads" as const,
                  title: "Document & PDF Ingestion",
                  desc: "Allow uploading PDF, DOCX, CSV, and Markdown files",
                },
                {
                  key: "allowMultiModel" as const,
                  title: "Multi-Model Engine Switching",
                  desc: "Allow selecting non-default models from the catalog",
                },
              ].map((flag) => {
                const enabled = featuresState[flag.key];
                return (
                  <div
                    key={flag.key}
                    onClick={() => setFeaturesState((prev) => ({ ...prev, [flag.key]: !prev[flag.key] }))}
                    className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 cursor-pointer transition-colors ${t.subcard}`}
                  >
                    <div>
                      <p className={`font-semibold ${t.textPrimary}`}>{flag.title}</p>
                      <p className={`text-[11px] mt-0.5 ${t.textSecondary}`}>{flag.desc}</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      className={`w-10 h-5.5 rounded-full transition-colors p-0.5 shrink-0 ${
                        enabled ? "bg-[#800020]" : isDark ? "bg-zinc-700" : "bg-zinc-300"
                      }`}
                    >
                      <span
                        className={`block w-4.5 h-4.5 rounded-full bg-white shadow-xs transition-transform ${
                          enabled ? "translate-x-4.5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>
                );
              })}

              <div className={`pt-3 border-t flex justify-end gap-2 ${isDark ? "border-zinc-800" : "border-zinc-100"}`}>
                <Button type="button" variant="ghost" size="sm" onClick={() => setManagingFeaturesOrg(null)} className={`h-9 rounded-xl text-xs cursor-pointer ${t.ghostBtn}`}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={featuresSaving} className="h-9 rounded-xl px-4 text-xs bg-[#800020] hover:bg-[#68001a] text-white font-semibold cursor-pointer">
                  {featuresSaving ? "Saving..." : "Save Entitlements"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 5: CREATE USER
          ===================================================================== */}
      {isCreatingUser && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${t.modalOverlay}`}
          onClick={() => setIsCreatingUser(false)}
        >
          <div
            className={`rounded-2xl border max-w-md w-full shadow-2xl p-6 space-y-4 ${t.modalCard}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`flex items-center justify-between pb-3 border-b ${isDark ? "border-zinc-800" : "border-zinc-100"}`}>
              <h3 className="font-bold text-sm">Provision User Account</h3>
              <button onClick={() => setIsCreatingUser(false)} className={`p-1 rounded-lg cursor-pointer ${t.ghostBtn}`}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className={`font-semibold ${t.textPrimary}`}>Full Name</label>
                <Input
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="e.g. Ama Mensah"
                  className={`h-9 text-xs rounded-xl ${t.input}`}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className={`font-semibold ${t.textPrimary}`}>Email Address</label>
                <Input
                  type="email"
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="ama@company.com"
                  className={`h-9 text-xs rounded-xl ${t.input}`}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className={`font-semibold ${t.textPrimary}`}>Initial Password</label>
                <Input
                  type="password"
                  value={newUserPassword}
                  onChange={(e) => setNewUserPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className={`h-9 text-xs rounded-xl ${t.input}`}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className={`font-semibold ${t.textPrimary}`}>Platform Role</label>
                  <select
                    value={newUserRole}
                    onChange={(e) => setNewUserRole(e.target.value)}
                    className={`w-full h-9 px-3 rounded-xl border text-xs ${t.input}`}
                  >
                    <option value="user">Workspace User</option>
                    <option value="superadmin">Superadmin</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className={`font-semibold ${t.textPrimary}`}>Assign Workspace</label>
                  <select
                    value={newUserOrgId}
                    onChange={(e) => setNewUserOrgId(e.target.value)}
                    className={`w-full h-9 px-3 rounded-xl border text-xs ${t.input}`}
                  >
                    <option value="">Auto / Default</option>
                    {organizations.map((org: any) => (
                      <option key={org.id} value={org.id}>
                        {org.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className={`pt-3 border-t flex justify-end gap-2 ${isDark ? "border-zinc-800" : "border-zinc-100"}`}>
                <Button type="button" variant="ghost" size="sm" onClick={() => setIsCreatingUser(false)} className={`h-9 rounded-xl text-xs cursor-pointer ${t.ghostBtn}`}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" className="h-9 rounded-xl px-4 text-xs bg-[#800020] hover:bg-[#68001a] text-white font-semibold cursor-pointer">
                  Create Account
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 6: RESET USER PASSWORD
          ===================================================================== */}
      {resettingUser && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${t.modalOverlay}`}
          onClick={() => setResettingUser(null)}
        >
          <div
            className={`rounded-2xl border max-w-sm w-full shadow-2xl p-6 space-y-4 ${t.modalCard}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`flex items-center justify-between pb-3 border-b ${isDark ? "border-zinc-800" : "border-zinc-100"}`}>
              <div className="flex items-center gap-2">
                <Key className="w-4 h-4 text-[#800020] dark:text-rose-400" />
                <h3 className="font-bold text-sm">Reset Password</h3>
              </div>
              <button onClick={() => setResettingUser(null)} className={`p-1 rounded-lg cursor-pointer ${t.ghostBtn}`}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleResetPassword} className="space-y-4 text-xs">
              <p className={`leading-relaxed ${t.textSecondary}`}>
                Set a new password for <strong className={t.textPrimary}>{resettingUser.email}</strong>.
              </p>
              <div className="space-y-1.5">
                <label className={`font-semibold ${t.textPrimary}`}>New Password</label>
                <Input
                  type="password"
                  value={resetPasswordVal}
                  onChange={(e) => setResetPasswordVal(e.target.value)}
                  placeholder="Min. 8 characters"
                  className={`h-9 text-xs rounded-xl ${t.input}`}
                  required
                />
              </div>
              <div className={`pt-3 border-t flex justify-end gap-2 ${isDark ? "border-zinc-800" : "border-zinc-100"}`}>
                <Button type="button" variant="ghost" size="sm" onClick={() => setResettingUser(null)} className={`h-9 rounded-xl text-xs cursor-pointer ${t.ghostBtn}`}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" className="h-9 rounded-xl px-4 text-xs bg-[#800020] hover:bg-[#68001a] text-white font-semibold cursor-pointer">
                  Update Password
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
