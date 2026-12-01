import React, { useState, useEffect } from "react";
import {
  Settings, User, CheckCircle, RefreshCw, Save, MapPin, Plus, Search,
  Edit2, Trash2, X
} from "lucide-react";
import { supabase } from "../../utils/supabase";
import { apiFetch } from "../../utils/api";

type Section = "profile" | "general" | "hubs";

const SECTIONS: { id: Section; label: string; desc: string; icon: React.ElementType }[] = [
  { id: "profile", label: "Profile Settings", desc: "Admin account & contact", icon: User },
  { id: "general", label: "General Settings", desc: "Platform & operational defaults", icon: Settings },
  { id: "hubs",    label: "Regional Hubs",    desc: "Logistics hubs & gateways", icon: MapPin },
];

const GENERAL_SETTINGS_STORAGE_KEY = "truckx_admin_general_settings";

interface GeneralSettingsState {
  organizationName: string;
  supportEmail: string;
  supportPhone: string;
  defaultQuoteValidityDays: string;
  defaultTransitDays: string;
  currency: string;
  timezone: string;
  autoExpireQuotes: boolean;
}

const DEFAULT_GENERAL_SETTINGS: GeneralSettingsState = {
  organizationName: "THE TRUCKX",
  supportEmail: "support@thetruckx.com",
  supportPhone: "+91 1800-120-0000",
  defaultQuoteValidityDays: "3",
  defaultTransitDays: "3",
  currency: "INR (₹)",
  timezone: "Asia/Kolkata (IST)",
  autoExpireQuotes: true,
};

export const SettingsModule: React.FC = () => {
  const [active, setActive] = useState<Section>("profile");
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Profile fields
  const [adminUser, setAdminUser] = useState<any>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState("");

  // General Settings fields
  const [general, setGeneral] = useState<GeneralSettingsState>(() => {
    try {
      const saved = localStorage.getItem(GENERAL_SETTINGS_STORAGE_KEY);
      if (saved) return { ...DEFAULT_GENERAL_SETTINGS, ...JSON.parse(saved) };
    } catch {
      // Ignore storage error
    }
    return DEFAULT_GENERAL_SETTINGS;
  });
  const [savingGeneral, setSavingGeneral] = useState(false);

  // Regional Hubs Master State
  const [hubs, setHubs] = useState<any[]>([]);
  const [loadingHubs, setLoadingHubs] = useState(false);
  const [hubSearch, setHubSearch] = useState("");
  const [regionFilter, setRegionFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  // Modal State for Add / Edit Hub
  const [showHubModal, setShowHubModal] = useState(false);
  const [editingHub, setEditingHub] = useState<any | null>(null);
  const [hubFormName, setHubFormName] = useState("");
  const [hubFormCity, setHubFormCity] = useState("");
  const [hubFormState, setHubFormState] = useState("");
  const [hubFormRegion, setHubFormRegion] = useState("North East");
  const [hubFormStatus, setHubFormStatus] = useState<"ACTIVE" | "INACTIVE">("ACTIVE");
  const [hubSaving, setHubSaving] = useState(false);
  const [hubFormError, setHubFormError] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  useEffect(() => {
    loadProfile();
  }, []);

  const loadHubs = async () => {
    setLoadingHubs(true);
    try {
      const { data, error } = await supabase
        .from("regional_hubs")
        .select("*")
        .order("name", { ascending: true });

      if (!error && data && data.length > 0) {
        setHubs(data);
        return;
      }

      const res = await apiFetch("/regional-hubs");
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.hubs)) {
          setHubs(json.hubs);
        }
      }
    } catch (err: any) {
      console.warn("Failed to load hubs:", err);
    } finally {
      setLoadingHubs(false);
    }
  };

  useEffect(() => {
    if (active === "hubs") {
      loadHubs();
    }
  }, [active]);

  const loadProfile = async () => {
    setLoading(true);
    try {
      const { data: sessionUser } = await supabase.auth.getUser();
      if (sessionUser?.user?.email) {
        setEmail(sessionUser.user.email);
      }

      const { data: adminRecord } = await supabase
        .from("admin_users")
        .select("*")
        .eq("email", sessionUser?.user?.email || "admin@necl.com")
        .maybeSingle();

      if (adminRecord) {
        setAdminUser(adminRecord);
        setName(adminRecord.name || sessionUser?.user?.user_metadata?.full_name || "Admin");
        setRole(adminRecord.role || "SUPER_ADMIN");
        if (adminRecord.phone) setPhone(adminRecord.phone);
      }
    } catch (err: any) {
      console.warn("Could not load admin user record:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast("Please enter your full name.");
      return;
    }
    setSaving(true);
    try {
      if (adminUser?.id) {
        const updatePayload: Record<string, any> = { name: name.trim() };
        if (phone.trim()) updatePayload.phone = phone.trim();
        const { error } = await supabase
          .from("admin_users")
          .update(updatePayload)
          .eq("id", adminUser.id);
        if (error && error.message?.includes("phone")) {
          await supabase
            .from("admin_users")
            .update({ name: name.trim() })
            .eq("id", adminUser.id);
        }
      }
      showToast("Profile settings saved successfully");
    } catch (err: any) {
      showToast(`Save error: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGeneral(true);
    try {
      localStorage.setItem(GENERAL_SETTINGS_STORAGE_KEY, JSON.stringify(general));
      showToast("General settings saved successfully");
    } catch (err: any) {
      showToast(`Save error: ${err?.message || "Unable to save settings"}`);
    } finally {
      setSavingGeneral(false);
    }
  };

  const openAddHubModal = () => {
    setEditingHub(null);
    setHubFormName("");
    setHubFormCity("");
    setHubFormState("");
    setHubFormRegion("North East");
    setHubFormStatus("ACTIVE");
    setHubFormError(null);
    setShowHubModal(true);
  };

  const openEditHubModal = (hub: any) => {
    setEditingHub(hub);
    setHubFormName(hub.name || "");
    setHubFormCity(hub.city || "");
    setHubFormState(hub.state || "");
    setHubFormRegion(hub.region || "North East");
    setHubFormStatus(hub.status || "ACTIVE");
    setHubFormError(null);
    setShowHubModal(true);
  };

  const handleSaveHub = async () => {
    setHubFormError(null);
    if (!hubFormName.trim()) {
      setHubFormError("Please enter Hub Name.");
      return;
    }
    if (!hubFormCity.trim()) {
      setHubFormError("Please enter City.");
      return;
    }
    if (!hubFormState.trim()) {
      setHubFormError("Please enter State.");
      return;
    }

    setHubSaving(true);
    try {
      if (editingHub) {
        const res = await apiFetch(`/regional-hubs/${editingHub.id}`, {
          method: "PUT",
          body: JSON.stringify({
            name: hubFormName.trim(),
            city: hubFormCity.trim(),
            state: hubFormState.trim(),
            region: hubFormRegion,
            status: hubFormStatus,
          }),
        });
        if (!res.ok) {
          await supabase
            .from("regional_hubs")
            .update({
              name: hubFormName.trim(),
              city: hubFormCity.trim(),
              state: hubFormState.trim(),
              region: hubFormRegion,
              status: hubFormStatus,
              updated_at: new Date().toISOString(),
            })
            .eq("id", editingHub.id);
        }
        showToast(`Regional Hub "${hubFormName.trim()}" updated successfully.`);
      } else {
        const res = await apiFetch("/regional-hubs", {
          method: "POST",
          body: JSON.stringify({
            name: hubFormName.trim(),
            city: hubFormCity.trim(),
            state: hubFormState.trim(),
            region: hubFormRegion,
          }),
        });
        if (!res.ok) {
          const newHubId = `hub_custom_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
          await supabase.from("regional_hubs").insert([
            {
              id: newHubId,
              name: hubFormName.trim(),
              city: hubFormCity.trim(),
              state: hubFormState.trim(),
              region: hubFormRegion,
              status: "ACTIVE",
              is_custom: true,
            },
          ]);
        }
        showToast(`Regional Hub "${hubFormName.trim()}" added successfully.`);
      }
      setShowHubModal(false);
      await loadHubs();
    } catch (err: any) {
      setHubFormError(err.message || "Failed to save regional hub.");
    } finally {
      setHubSaving(false);
    }
  };

  const handleToggleHubStatus = async (hub: any) => {
    const newStatus = hub.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    try {
      await apiFetch(`/regional-hubs/${hub.id}`, {
        method: "PUT",
        body: JSON.stringify({ status: newStatus }),
      });
      await supabase
        .from("regional_hubs")
        .update({ status: newStatus, updated_at: new Date().toISOString() })
        .eq("id", hub.id);

      setHubs((prev) =>
        prev.map((h) => (h.id === hub.id ? { ...h, status: newStatus } : h))
      );
      showToast(`Hub status changed to ${newStatus}`);
    } catch (err: any) {
      showToast(`Update error: ${err.message}`);
    }
  };

  const handleDeleteHub = async (hub: any) => {
    if (!window.confirm(`Are you sure you want to deactivate hub "${hub.name}"?`)) {
      return;
    }
    try {
      await apiFetch(`/regional-hubs/${hub.id}`, { method: "DELETE" });
      await supabase
        .from("regional_hubs")
        .update({ status: "INACTIVE", updated_at: new Date().toISOString() })
        .eq("id", hub.id);

      setHubs((prev) =>
        prev.map((h) => (h.id === hub.id ? { ...h, status: "INACTIVE" } : h))
      );
      showToast(`Hub "${hub.name}" deactivated.`);
    } catch (err: any) {
      showToast(`Deactivate error: ${err.message}`);
    }
  };

  const filteredHubs = hubs.filter((hub) => {
    const q = hubSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      hub.name?.toLowerCase().includes(q) ||
      hub.city?.toLowerCase().includes(q) ||
      hub.state?.toLowerCase().includes(q);
    const matchesRegion = regionFilter === "ALL" || hub.region === regionFilter;
    const matchesStatus = statusFilter === "ALL" || (hub.status || "ACTIVE") === statusFilter;
    return matchesSearch && matchesRegion && matchesStatus;
  });

  const avatarInitials = (name || email || "AD")
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="cli-dir-wrapper">
      {toastMessage && (
        <div className="toast-success" style={{ position: "fixed", bottom: 24, right: 24, zIndex: 9999 }}>
          <CheckCircle size={16} />
          <span>{toastMessage}</span>
        </div>
      )}

      <div className="page-breadcrumb">
        <span className="breadcrumb-link">System</span>
        <span className="breadcrumb-sep">›</span>
        <span className="breadcrumb-current">Settings &amp; Configuration</span>
      </div>

      <div className="page-header-row" style={{ marginBottom: "1.25rem" }}>
        <div>
          <h1 className="page-title">Settings &amp; Configuration</h1>
          <p className="page-subtitle">
            Manage administrator profile, general platform defaults, and regional logistics hubs.
          </p>
        </div>
      </div>

      <div className="settings-layout-grid">
        {/* Settings Navigation Sidebar */}
        <nav className="client-table-card settings-nav-card" aria-label="Settings Navigation">
          <p className="settings-nav-heading">Settings Menu</p>
          <div className="settings-nav-list">
            {SECTIONS.map((s) => {
              const Icon = s.icon;
              const isActive = active === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setActive(s.id)}
                  className={`settings-nav-btn ${isActive ? "is-active" : ""}`}
                >
                  <div className={`settings-nav-icon ${isActive ? "is-active" : ""}`}>
                    <Icon size={17} />
                  </div>
                  <div style={{ textAlign: "left" }}>
                    <div className="settings-nav-label">{s.label}</div>
                    <div className="settings-nav-desc">{s.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Content Panel */}
        <div className="client-table-card" style={{ padding: "28px" }}>
          {active === "profile" && (
            <form onSubmit={handleSaveProfile}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 16, paddingBottom: 20, marginBottom: 24, borderBottom: "1px solid #E2E8F0" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <div style={{
                    width: 52,
                    height: 52,
                    borderRadius: 14,
                    background: "#FFF5F0",
                    border: "1px solid #FED7AA",
                    color: "#F05A22",
                    fontWeight: 800,
                    fontSize: 18,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}>
                    {avatarInitials}
                  </div>
                  <div>
                    <h2 style={{ fontSize: "1.125rem", fontWeight: 700, color: "#0F172A", margin: 0 }}>
                      Profile Settings
                    </h2>
                    <p style={{ margin: "2px 0 0", fontSize: "0.85rem", color: "#64748B" }}>
                      Update your administrator name and contact information.
                    </p>
                  </div>
                </div>
                {role && (
                  <span style={{
                    padding: "4px 10px",
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: 700,
                    background: "#FFF5F0",
                    color: "#F05A22",
                    border: "1px solid #FED7AA",
                  }}>
                    {role}
                  </span>
                )}
              </div>

              {loading ? (
                <div style={{ padding: "2rem 0", color: "#64748B", display: "flex", alignItems: "center", gap: 8 }}>
                  <RefreshCw size={16} className="animate-spin" />
                  <span>Loading profile...</span>
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "1.1rem", maxWidth: "680px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "0.85rem", color: "#475569", marginBottom: "0.4rem", fontWeight: 600 }}>
                      Full Name *
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Enter full name"
                      className="filter-text-input"
                      style={{ width: "100%", padding: "9px 14px", borderRadius: "8px" }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "0.85rem", color: "#475569", marginBottom: "0.4rem", fontWeight: 600 }}>
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98XXXXXXXX"
                      className="filter-text-input"
                      style={{ width: "100%", padding: "9px 14px", borderRadius: "8px" }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "0.85rem", color: "#475569", marginBottom: "0.4rem", fontWeight: 600 }}>
                      Email Address
                    </label>
                    <input
                      type="email"
                      value={email}
                      disabled
                      className="filter-text-input"
                      style={{ width: "100%", padding: "9px 14px", background: "#F8FAFC", borderRadius: "8px", color: "#64748B" }}
                    />
                    <span style={{ fontSize: "0.75rem", color: "#94A3B8", marginTop: 4, display: "block" }}>
                      Authenticated account email (read-only)
                    </span>
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "0.85rem", color: "#475569", marginBottom: "0.4rem", fontWeight: 600 }}>
                      Assigned Role
                    </label>
                    <input
                      type="text"
                      value={role || "ADMIN"}
                      disabled
                      className="filter-text-input"
                      style={{ width: "100%", padding: "9px 14px", background: "#F8FAFC", borderRadius: "8px", color: "#64748B" }}
                    />
                  </div>

                  <div style={{ gridColumn: "1 / -1", paddingTop: 8 }}>
                    <button
                      type="submit"
                      className="btn-create-orange"
                      disabled={saving}
                    >
                      <Save size={16} />
                      <span>{saving ? "Saving..." : "Save Profile Changes"}</span>
                    </button>
                  </div>
                </div>
              )}
            </form>
          )}

          {active === "general" && (
            <form onSubmit={handleSaveGeneral}>
              <div style={{ paddingBottom: 18, marginBottom: 22, borderBottom: "1px solid #E2E8F0" }}>
                <h2 style={{ fontSize: "1.125rem", fontWeight: 700, color: "#0F172A", margin: 0 }}>
                  General Settings
                </h2>
                <p style={{ margin: "2px 0 0", fontSize: "0.85rem", color: "#64748B" }}>
                  Configure organization details, regional formats, and default quotation rules.
                </p>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "1.1rem", maxWidth: "680px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.85rem", color: "#475569", marginBottom: "0.4rem", fontWeight: 600 }}>
                    Organization Name
                  </label>
                  <input
                    type="text"
                    value={general.organizationName}
                    onChange={(e) => setGeneral({ ...general, organizationName: e.target.value })}
                    className="filter-text-input"
                    style={{ width: "100%", padding: "9px 14px", borderRadius: "8px" }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "0.85rem", color: "#475569", marginBottom: "0.4rem", fontWeight: 600 }}>
                    Support Email
                  </label>
                  <input
                    type="email"
                    value={general.supportEmail}
                    onChange={(e) => setGeneral({ ...general, supportEmail: e.target.value })}
                    className="filter-text-input"
                    style={{ width: "100%", padding: "9px 14px", borderRadius: "8px" }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "0.85rem", color: "#475569", marginBottom: "0.4rem", fontWeight: 600 }}>
                    Support Helpline
                  </label>
                  <input
                    type="text"
                    value={general.supportPhone}
                    onChange={(e) => setGeneral({ ...general, supportPhone: e.target.value })}
                    className="filter-text-input"
                    style={{ width: "100%", padding: "9px 14px", borderRadius: "8px" }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "0.85rem", color: "#475569", marginBottom: "0.4rem", fontWeight: 600 }}>
                    Currency
                  </label>
                  <select
                    value={general.currency}
                    onChange={(e) => setGeneral({ ...general, currency: e.target.value })}
                    className="filter-text-input"
                    style={{ width: "100%", padding: "9px 14px", borderRadius: "8px" }}
                  >
                    <option value="INR (₹)">INR (₹)</option>
                    <option value="USD ($)">USD ($)</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "0.85rem", color: "#475569", marginBottom: "0.4rem", fontWeight: 600 }}>
                    Timezone
                  </label>
                  <select
                    value={general.timezone}
                    onChange={(e) => setGeneral({ ...general, timezone: e.target.value })}
                    className="filter-text-input"
                    style={{ width: "100%", padding: "9px 14px", borderRadius: "8px" }}
                  >
                    <option value="Asia/Kolkata (IST)">Asia/Kolkata (IST)</option>
                    <option value="UTC">UTC</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "0.85rem", color: "#475569", marginBottom: "0.4rem", fontWeight: 600 }}>
                    Default Quote Validity (Days)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={general.defaultQuoteValidityDays}
                    onChange={(e) => setGeneral({ ...general, defaultQuoteValidityDays: e.target.value })}
                    className="filter-text-input"
                    style={{ width: "100%", padding: "9px 14px", borderRadius: "8px" }}
                  />
                </div>

                <div style={{ gridColumn: "1 / -1" }}>
                  <label
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "14px 16px",
                      background: "#F8FAFC",
                      border: "1px solid #E2E8F0",
                      borderRadius: "10px",
                      cursor: "pointer",
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, color: "#0F172A", fontSize: "0.9rem" }}>
                        Auto-Expire Unaccepted Quotations
                      </div>
                      <div style={{ fontSize: "0.8rem", color: "#64748B", marginTop: 2 }}>
                        Automatically mark client quotations as expired after their validity window ends.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={general.autoExpireQuotes}
                      onChange={(e) => setGeneral({ ...general, autoExpireQuotes: e.target.checked })}
                      style={{ width: 18, height: 18, accentColor: "#F05A22", cursor: "pointer" }}
                    />
                  </label>
                </div>

                <div style={{ gridColumn: "1 / -1", paddingTop: 6 }}>
                  <button type="submit" className="btn-create-orange" disabled={savingGeneral}>
                    <Save size={16} />
                    <span>{savingGeneral ? "Saving..." : "Save General Settings"}</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {active === "hubs" && (
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: "1.25rem" }}>
                <div>
                  <h2 style={{ fontSize: "1.125rem", fontWeight: 700, color: "#0F172A", margin: "0 0 0.25rem" }}>
                    Regional Logistics Hubs
                  </h2>
                  <p style={{ margin: 0, fontSize: "0.85rem", color: "#64748B" }}>
                    Configure regional hubs and transit gateways used across transport operations.
                  </p>
                </div>
                <div style={{ display: "flex", gap: "0.5rem" }}>
                  <button
                    className="btn-sub-action"
                    onClick={loadHubs}
                    disabled={loadingHubs}
                    style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}
                  >
                    <RefreshCw size={14} className={loadingHubs ? "animate-spin" : ""} />
                    <span>Refresh</span>
                  </button>
                  <button
                    className="btn-create-orange"
                    onClick={openAddHubModal}
                    style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}
                  >
                    <Plus size={16} />
                    <span>Add Regional Hub</span>
                  </button>
                </div>
              </div>

              {/* Compact Stats Overview */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "0.85rem", marginBottom: "1.25rem" }}>
                <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: "10px", padding: "0.9rem 1rem" }}>
                  <span style={{ fontSize: "0.72rem", fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>Total Hubs</span>
                  <div style={{ fontSize: "1.4rem", fontWeight: 800, color: "#0F172A", marginTop: 2 }}>{hubs.length}</div>
                </div>
                <div style={{ background: "#F0FDF4", border: "1px solid #DCFCE7", borderRadius: "10px", padding: "0.9rem 1rem" }}>
                  <span style={{ fontSize: "0.72rem", fontWeight: 700, color: "#166534", textTransform: "uppercase" }}>Active Hubs</span>
                  <div style={{ fontSize: "1.4rem", fontWeight: 800, color: "#15803D", marginTop: 2 }}>
                    {hubs.filter((h) => (h.status || "ACTIVE") === "ACTIVE").length}
                  </div>
                </div>
                <div style={{ background: "#FFF7ED", border: "1px solid #FFEDD5", borderRadius: "10px", padding: "0.9rem 1rem" }}>
                  <span style={{ fontSize: "0.72rem", fontWeight: 700, color: "#9A3412", textTransform: "uppercase" }}>Custom Hubs</span>
                  <div style={{ fontSize: "1.4rem", fontWeight: 800, color: "#C2410C", marginTop: 2 }}>
                    {hubs.filter((h) => h.is_custom).length}
                  </div>
                </div>
                <div style={{ background: "#F1F5F9", border: "1px solid #E2E8F0", borderRadius: "10px", padding: "0.9rem 1rem" }}>
                  <span style={{ fontSize: "0.72rem", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>Showing</span>
                  <div style={{ fontSize: "1.4rem", fontWeight: 800, color: "#334155", marginTop: 2 }}>
                    {filteredHubs.length}
                  </div>
                </div>
              </div>

              {/* Filters */}
              <div style={{ display: "flex", gap: "0.75rem", marginBottom: "1rem", flexWrap: "wrap", alignItems: "center" }}>
                <div style={{ position: "relative", flex: 1, minWidth: "220px" }}>
                  <Search size={16} color="#94A3B8" style={{ position: "absolute", left: 12, top: 11 }} />
                  <input
                    type="text"
                    value={hubSearch}
                    onChange={(e) => setHubSearch(e.target.value)}
                    placeholder="Search by hub name, city, or state..."
                    className="filter-text-input"
                    style={{ width: "100%", padding: "9px 12px 9px 36px", borderRadius: "8px" }}
                  />
                </div>

                <select
                  value={regionFilter}
                  onChange={(e) => setRegionFilter(e.target.value)}
                  className="filter-text-input"
                  style={{ padding: "9px 12px", borderRadius: "8px" }}
                >
                  <option value="ALL">All Regions</option>
                  <option value="North East">North East</option>
                  <option value="East">East</option>
                  <option value="North">North</option>
                  <option value="West">West</option>
                  <option value="South">South</option>
                  <option value="Central">Central</option>
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="filter-text-input"
                  style={{ padding: "9px 12px", borderRadius: "8px" }}
                >
                  <option value="ALL">All Status</option>
                  <option value="ACTIVE">Active Only</option>
                  <option value="INACTIVE">Inactive Only</option>
                </select>
              </div>

              {/* Hubs Table */}
              {loadingHubs ? (
                <div style={{ padding: "2.5rem", textAlign: "center", color: "#64748B" }}>
                  <RefreshCw size={24} className="animate-spin" style={{ margin: "0 auto 8px" }} />
                  <div>Loading regional hubs...</div>
                </div>
              ) : filteredHubs.length === 0 ? (
                <div style={{ padding: "3rem 1.5rem", textAlign: "center", border: "1px solid #E2E8F0", borderRadius: "10px", background: "#F8FAFC" }}>
                  <MapPin size={28} color="#F05A22" style={{ margin: "0 auto 10px" }} />
                  <div style={{ fontWeight: 700, color: "#0F172A", fontSize: "1rem", marginBottom: 4 }}>
                    No Regional Hubs Found
                  </div>
                  <div style={{ fontSize: "0.85rem", color: "#64748B", marginBottom: 14 }}>
                    {hubSearch || regionFilter !== "ALL" || statusFilter !== "ALL"
                      ? "No hubs matched your current filters."
                      : "Add a regional logistics hub to get started."}
                  </div>
                  <button className="btn-create-orange" onClick={openAddHubModal} style={{ margin: "0 auto" }}>
                    <Plus size={15} />
                    <span>Add Regional Hub</span>
                  </button>
                </div>
              ) : (
                <div style={{ border: "1px solid #E2E8F0", borderRadius: "10px", overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem", textAlign: "left", minWidth: 680 }}>
                    <thead>
                      <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", color: "#64748B", fontWeight: 600 }}>
                        <th style={{ padding: "12px 16px" }}>Hub Name</th>
                        <th style={{ padding: "12px 16px" }}>Location</th>
                        <th style={{ padding: "12px 16px" }}>Region</th>
                        <th style={{ padding: "12px 16px" }}>Type</th>
                        <th style={{ padding: "12px 16px" }}>Status</th>
                        <th style={{ padding: "12px 16px", textAlign: "right" }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredHubs.map((hub) => {
                        const isActive = (hub.status || "ACTIVE") === "ACTIVE";
                        return (
                          <tr key={hub.id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                            <td style={{ padding: "12px 16px" }}>
                              <div style={{ fontWeight: 600, color: "#0F172A" }}>{hub.name}</div>
                              <div style={{ fontSize: "0.75rem", color: "#94A3B8" }}>ID: {hub.id}</div>
                            </td>
                            <td style={{ padding: "12px 16px", color: "#334155" }}>
                              {hub.city ? `${hub.city}, ` : ""}{hub.state}
                            </td>
                            <td style={{ padding: "12px 16px" }}>
                              <span style={{
                                padding: "3px 8px",
                                borderRadius: 4,
                                fontSize: "0.75rem",
                                fontWeight: 600,
                                background: hub.region === "North East" ? "#FFF7ED" : "#EFF6FF",
                                color: hub.region === "North East" ? "#C2410C" : "#1D4ED8",
                              }}>
                                {hub.region || "National"}
                              </span>
                            </td>
                            <td style={{ padding: "12px 16px" }}>
                              <span style={{
                                padding: "3px 8px",
                                borderRadius: 4,
                                fontSize: "0.75rem",
                                fontWeight: 600,
                                background: hub.is_custom ? "#FEF3C7" : "#F1F5F9",
                                color: hub.is_custom ? "#92400E" : "#475569",
                              }}>
                                {hub.is_custom ? "Custom" : "Standard"}
                              </span>
                            </td>
                            <td style={{ padding: "12px 16px" }}>
                              <span style={{
                                padding: "3px 8px",
                                borderRadius: 4,
                                fontSize: "0.75rem",
                                fontWeight: 600,
                                background: isActive ? "#DCFCE7" : "#F1F5F9",
                                color: isActive ? "#15803D" : "#94A3B8",
                              }}>
                                {isActive ? "Active" : "Inactive"}
                              </span>
                            </td>
                            <td style={{ padding: "12px 16px", textAlign: "right" }}>
                              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.4rem" }}>
                                <button
                                  onClick={() => openEditHubModal(hub)}
                                  title="Edit Hub Details"
                                  style={{
                                    border: "1px solid #CBD5E1",
                                    background: "#FFFFFF",
                                    borderRadius: 6,
                                    padding: "6px 8px",
                                    cursor: "pointer",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 4,
                                    fontSize: "0.75rem",
                                    color: "#334155",
                                  }}
                                >
                                  <Edit2 size={13} color="#2563EB" />
                                  <span>Edit</span>
                                </button>

                                <button
                                  onClick={() => handleToggleHubStatus(hub)}
                                  title={isActive ? "Deactivate Hub" : "Activate Hub"}
                                  style={{
                                    border: "1px solid #CBD5E1",
                                    background: "#FFFFFF",
                                    borderRadius: 6,
                                    padding: "6px 8px",
                                    cursor: "pointer",
                                    fontSize: "0.75rem",
                                    color: isActive ? "#D97706" : "#16A34A",
                                  }}
                                >
                                  {isActive ? "Disable" : "Enable"}
                                </button>

                                {hub.is_custom && (
                                  <button
                                    onClick={() => handleDeleteHub(hub)}
                                    title="Remove Custom Hub"
                                    style={{
                                      border: "1px solid #FCA5A5",
                                      background: "#FEF2F2",
                                      borderRadius: 6,
                                      padding: "6px 8px",
                                      cursor: "pointer",
                                      fontSize: "0.75rem",
                                      color: "#DC2626",
                                    }}
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Add / Edit Hub Modal */}
              {showHubModal && (
                <div style={{
                  position: "fixed",
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  background: "rgba(15, 23, 42, 0.6)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  zIndex: 10000,
                  padding: 16,
                }}>
                  <div style={{
                    background: "#FFFFFF",
                    borderRadius: 12,
                    padding: "24px",
                    width: "100%",
                    maxWidth: "500px",
                    boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.2)",
                  }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
                      <h3 style={{ fontSize: "1.1rem", fontWeight: 700, color: "#0F172A", margin: 0 }}>
                        {editingHub ? "Edit Regional Logistics Hub" : "Add New Regional Logistics Hub"}
                      </h3>
                      <button
                        onClick={() => setShowHubModal(false)}
                        style={{ border: "none", background: "transparent", cursor: "pointer", padding: 4 }}
                      >
                        <X size={18} color="#64748B" />
                      </button>
                    </div>

                    {hubFormError && (
                      <div style={{
                        padding: "10px 14px",
                        background: "#FEF2F2",
                        border: "1px solid #F87171",
                        borderRadius: 8,
                        color: "#DC2626",
                        fontSize: "0.85rem",
                        marginBottom: "1rem",
                      }}>
                        {hubFormError}
                      </div>
                    )}

                    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                      <div>
                        <label style={{ display: "block", fontSize: "0.85rem", color: "#64748B", marginBottom: "0.4rem", fontWeight: 600 }}>
                          Hub Name *
                        </label>
                        <input
                          type="text"
                          value={hubFormName}
                          onChange={(e) => setHubFormName(e.target.value)}
                          placeholder="e.g. Guwahati (Gateway Hub) or Tezpur Freight Terminal"
                          className="filter-text-input"
                          style={{ width: "100%", padding: "9px 12px", borderRadius: 8 }}
                        />
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
                        <div>
                          <label style={{ display: "block", fontSize: "0.85rem", color: "#64748B", marginBottom: "0.4rem", fontWeight: 600 }}>
                            City *
                          </label>
                          <input
                            type="text"
                            value={hubFormCity}
                            onChange={(e) => setHubFormCity(e.target.value)}
                            placeholder="e.g. Guwahati"
                            className="filter-text-input"
                            style={{ width: "100%", padding: "9px 12px", borderRadius: 8 }}
                          />
                        </div>

                        <div>
                          <label style={{ display: "block", fontSize: "0.85rem", color: "#64748B", marginBottom: "0.4rem", fontWeight: 600 }}>
                            State *
                          </label>
                          <input
                            type="text"
                            value={hubFormState}
                            onChange={(e) => setHubFormState(e.target.value)}
                            placeholder="e.g. Assam"
                            className="filter-text-input"
                            style={{ width: "100%", padding: "9px 12px", borderRadius: 8 }}
                          />
                        </div>
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
                        <div>
                          <label style={{ display: "block", fontSize: "0.85rem", color: "#64748B", marginBottom: "0.4rem", fontWeight: 600 }}>
                            Region *
                          </label>
                          <select
                            value={hubFormRegion}
                            onChange={(e) => setHubFormRegion(e.target.value)}
                            className="filter-text-input"
                            style={{ width: "100%", padding: "9px 12px", borderRadius: 8 }}
                          >
                            <option value="North East">North East</option>
                            <option value="East">East</option>
                            <option value="North">North</option>
                            <option value="West">West</option>
                            <option value="South">South</option>
                            <option value="Central">Central</option>
                            <option value="National">National</option>
                          </select>
                        </div>

                        <div>
                          <label style={{ display: "block", fontSize: "0.85rem", color: "#64748B", marginBottom: "0.4rem", fontWeight: 600 }}>
                            Operating Status
                          </label>
                          <select
                            value={hubFormStatus}
                            onChange={(e) => setHubFormStatus(e.target.value as "ACTIVE" | "INACTIVE")}
                            className="filter-text-input"
                            style={{ width: "100%", padding: "9px 12px", borderRadius: 8 }}
                          >
                            <option value="ACTIVE">ACTIVE</option>
                            <option value="INACTIVE">INACTIVE</option>
                          </select>
                        </div>
                      </div>

                      <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem", marginTop: "0.75rem" }}>
                        <button
                          type="button"
                          className="btn-sub-action"
                          onClick={() => setShowHubModal(false)}
                          disabled={hubSaving}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="btn-create-orange"
                          onClick={handleSaveHub}
                          disabled={hubSaving}
                          style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}
                        >
                          {hubSaving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
                          <span>{hubSaving ? "Saving..." : editingHub ? "Save Changes" : "Create Hub"}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <style>{`
        .settings-layout-grid {
          display: grid;
          grid-template-columns: 260px 1fr;
          gap: 1.5rem;
          align-items: start;
        }
        .settings-nav-card {
          padding: 1.15rem;
          height: fit-content;
        }
        .settings-nav-heading {
          font-size: 0.72rem;
          font-weight: 700;
          color: #94A3B8;
          text-transform: uppercase;
          letter-spacing: 0.06em;
          margin: 0 0 0.75rem 0.25rem;
        }
        .settings-nav-list {
          display: flex;
          flex-direction: column;
          gap: 0.4rem;
        }
        .settings-nav-btn {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          width: 100%;
          padding: 0.7rem 0.85rem;
          background: transparent;
          border: 1px solid transparent;
          border-radius: 10px;
          cursor: pointer;
          color: #475569;
          transition: all 0.15s ease;
        }
        .settings-nav-btn:hover {
          background: #F8FAFC;
        }
        .settings-nav-btn.is-active {
          background: #FFF5F0;
          border-color: #FDBA74;
          color: #F05A22;
        }
        .settings-nav-icon {
          width: 34px;
          height: 34px;
          border-radius: 8px;
          background: #F1F5F9;
          color: #64748B;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .settings-nav-icon.is-active {
          background: #F05A22;
          color: #FFFFFF;
        }
        .settings-nav-label {
          font-size: 0.9rem;
          font-weight: 700;
          line-height: 1.2;
        }
        .settings-nav-desc {
          font-size: 0.75rem;
          color: #64748B;
          margin-top: 2px;
        }
        @media (max-width: 900px) {
          .settings-layout-grid {
            grid-template-columns: 1fr;
          }
          .settings-nav-list {
            flex-direction: row;
            flex-wrap: wrap;
          }
          .settings-nav-btn {
            flex: 1 1 200px;
          }
        }
      `}</style>
    </div>
  );
};
