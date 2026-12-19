import { useEffect, useState } from "react";
import { Check, Copy, Loader2, Mail, Trash2, UserPlus, X } from "lucide-react";
import {
  addAllowedUser,
  ADMIN_EMAIL,
  APP_PUBLIC_URL,
  buildInviteMessage,
  fetchAllowedUsers,
  revokeAllowedUser,
  type AllowedUserInvite,
} from "./statsUtils";
import type { ThemePalette } from "./theme";

interface InvitesModalProps {
  adminEmail: string;
  theme: ThemePalette;
  onClose: () => void;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function InvitesModal({ adminEmail, theme, onClose }: InvitesModalProps) {
  const [invites, setInvites] = useState<AllowedUserInvite[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [emailInput, setEmailInput] = useState("");
  const [nameInput, setNameInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);
  const [justAdded, setJustAdded] = useState<AllowedUserInvite | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchAllowedUsers()
      .then((list) => {
        if (cancelled) return;
        setInvites(list);
        setLoaded(true);
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        setError(`Could not load invites: ${msg}`);
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleAddInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = emailInput.trim().toLowerCase();
    if (!EMAIL_REGEX.test(cleaned)) {
      setError("Please enter a valid Google email address.");
      return;
    }
    if (cleaned === ADMIN_EMAIL) {
      setError("Your admin email already has permanent access.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const created = await addAllowedUser(cleaned, nameInput, adminEmail);
      setInvites((prev) => [created, ...prev.filter((i) => i.email !== created.email)]);
      setJustAdded(created);
      setEmailInput("");
      setNameInput("");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(`Failed to add invite: ${msg}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async (invite: AllowedUserInvite) => {
    if (!window.confirm(`Revoke Track It access for ${invite.email}?`)) return;
    setError(null);
    try {
      await revokeAllowedUser(invite.email);
      setInvites((prev) => prev.filter((i) => i.email !== invite.email));
      if (justAdded?.email === invite.email) setJustAdded(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(`Failed to revoke access: ${msg}`);
    }
  };

  const handleCopyInvite = async (invite: AllowedUserInvite) => {
    const text = buildInviteMessage(invite.email, invite.name);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedEmail(invite.email);
      setTimeout(() => setCopiedEmail((curr) => (curr === invite.email ? null : curr)), 2000);
    } catch {
      setError("Clipboard access was blocked by the browser.");
    }
  };

  const buildMailtoHref = (invite: AllowedUserInvite) => {
    const subject = encodeURIComponent("You're invited to Track It!");
    const body = encodeURIComponent(buildInviteMessage(invite.email, invite.name));
    return `mailto:${encodeURIComponent(invite.email)}?subject=${subject}&body=${body}`;
  };

  const buildGmailHref = (invite: AllowedUserInvite) => {
    const to = encodeURIComponent(invite.email);
    const subject = encodeURIComponent("You're invited to Track It!");
    const body = encodeURIComponent(buildInviteMessage(invite.email, invite.name));
    return `https://mail.google.com/mail/?view=cm&fs=1&to=${to}&su=${subject}&body=${body}`;
  };

  const inputStyle: React.CSSProperties = {
    width: "100%",
    padding: "10px 12px",
    borderRadius: 10,
    border: `1px solid ${theme.border}`,
    background: theme.surfaceAlt,
    color: theme.text,
    fontSize: 14,
    boxSizing: "border-box",
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: theme.overlayBg,
        display: "grid",
        placeItems: "center",
        padding: 16,
        zIndex: 55,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 540,
          maxHeight: "90vh",
          overflowY: "auto",
          background: theme.surface,
          border: `1px solid ${theme.border}`,
          borderRadius: 20,
          padding: 24,
          color: theme.text,
          boxShadow: "0 24px 60px rgba(0,0,0,0.4)",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 12,
            marginBottom: 16,
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: 20, display: "flex", alignItems: "center", gap: 8 }}>
              <UserPlus size={20} color={theme.accent} /> Invite Users
            </h2>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: theme.textMuted }}>
              Approved Google accounts get their own private trackers at{" "}
              <a
                href={APP_PUBLIC_URL}
                target="_blank"
                rel="noreferrer"
                style={{ color: theme.accent, textDecoration: "none", fontWeight: 600 }}
              >
                track-it-79d95.web.app
              </a>
              .
            </p>
          </div>
          <button
            onClick={onClose}
            title="Close"
            style={{
              background: theme.surfaceAlt,
              color: theme.textMuted,
              border: `1px solid ${theme.border}`,
              borderRadius: 10,
              padding: 8,
              cursor: "pointer",
              display: "grid",
              placeItems: "center",
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Add Invite Form */}
        <form
          onSubmit={handleAddInvite}
          style={{
            background: theme.surfaceAlt,
            border: `1px solid ${theme.border}`,
            borderRadius: 14,
            padding: 14,
            marginBottom: 16,
            display: "grid",
            gap: 10,
          }}
        >
          <div style={{ display: "grid", gridTemplateColumns: "1fr 140px", gap: 8 }}>
            <input
              type="email"
              required
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="Google email (e.g. friend@gmail.com)"
              style={inputStyle}
            />
            <input
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Name (optional)"
              style={inputStyle}
            />
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button
              type="submit"
              disabled={submitting}
              style={{
                background: theme.accent,
                color: "#FFFFFF",
                border: "none",
                borderRadius: 10,
                padding: "9px 16px",
                fontWeight: 600,
                fontSize: 14,
                cursor: submitting ? "wait" : "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <UserPlus size={15} />
              {submitting ? "Adding..." : "Allow & Create Invite"}
            </button>
          </div>
        </form>

        {error && (
          <div
            style={{
              background: "rgba(220, 38, 38, 0.14)",
              border: "1px solid rgba(220, 38, 38, 0.45)",
              color: "#EF4444",
              borderRadius: 10,
              padding: "10px 12px",
              fontSize: 13,
              marginBottom: 14,
            }}
          >
            {error}
          </div>
        )}

        {justAdded && (
          <div
            style={{
              background: "rgba(22, 163, 74, 0.14)",
              border: "1px solid rgba(22, 163, 74, 0.45)",
              borderRadius: 12,
              padding: "12px 14px",
              marginBottom: 16,
              fontSize: 13,
            }}
          >
            <div style={{ fontWeight: 700, color: "#16A34A", marginBottom: 8 }}>
              ✓ {justAdded.email} now has access! Send them their invite:
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <a
                href={buildGmailHref(justAdded)}
                target="_blank"
                rel="noreferrer"
                style={{
                  background: "#16A34A",
                  color: "#FFFFFF",
                  textDecoration: "none",
                  borderRadius: 9,
                  padding: "7px 13px",
                  fontWeight: 600,
                  fontSize: 13,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Mail size={14} /> Send via Gmail
              </a>
              <button
                type="button"
                onClick={() => handleCopyInvite(justAdded)}
                style={{
                  background: theme.surface,
                  color: theme.text,
                  border: `1px solid ${theme.border}`,
                  borderRadius: 9,
                  padding: "7px 13px",
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                {copiedEmail === justAdded.email ? (
                  <>
                    <Check size={14} color="#16A34A" /> Copied!
                  </>
                ) : (
                  <>
                    <Copy size={14} /> Copy Invite Text
                  </>
                )}
              </button>
              <a
                href={buildMailtoHref(justAdded)}
                style={{
                  background: theme.surface,
                  color: theme.textMuted,
                  border: `1px solid ${theme.border}`,
                  textDecoration: "none",
                  borderRadius: 9,
                  padding: "7px 11px",
                  fontWeight: 600,
                  fontSize: 12,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                }}
              >
                Default Mail App
              </a>
            </div>
          </div>
        )}

        {/* Approved Users List */}
        <div>
          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.05em",
              color: theme.textMuted,
              marginBottom: 8,
            }}
          >
            Approved Accounts ({invites.length + 1})
          </div>

          <div
            style={{
              border: `1px solid ${theme.border}`,
              borderRadius: 12,
              overflow: "hidden",
            }}
          >
            {/* Always-included Admin row */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "10px 14px",
                background: theme.surfaceAlt,
              }}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{ADMIN_EMAIL}</div>
                <div style={{ fontSize: 12, color: theme.textMuted }}>Owner / Admin</div>
              </div>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  background: theme.accentSoft,
                  color: theme.accent,
                  padding: "3px 9px",
                  borderRadius: 99,
                }}
              >
                ADMIN
              </span>
            </div>

            {!loaded ? (
              <div
                style={{
                  padding: 20,
                  textAlign: "center",
                  color: theme.textMuted,
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",
                  gap: 8,
                  fontSize: 13,
                  borderTop: `1px solid ${theme.border}`,
                }}
              >
                <Loader2 size={15} style={{ animation: "spin 1s linear infinite" }} />
                Loading invited users...
              </div>
            ) : invites.length === 0 ? (
              <div
                style={{
                  padding: 16,
                  textAlign: "center",
                  color: theme.textMuted,
                  fontSize: 13,
                  borderTop: `1px solid ${theme.border}`,
                }}
              >
                No other users invited yet. Add a Google email above to invite someone.
              </div>
            ) : (
              invites.map((inv) => (
                <div
                  key={inv.email}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    padding: "10px 14px",
                    borderTop: `1px solid ${theme.border}`,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: 14,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {inv.name ? `${inv.name} ` : ""}
                      <span style={{ fontWeight: inv.name ? 400 : 600, color: inv.name ? theme.textMuted : theme.text }}>
                        {inv.name ? `(${inv.email})` : inv.email}
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: theme.textMuted }}>
                      {inv.invitedAt
                        ? `Invited ${inv.invitedAt.toLocaleDateString()}`
                        : "Invited"}
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                    <a
                      href={buildGmailHref(inv)}
                      target="_blank"
                      rel="noreferrer"
                      title="Send invite via Gmail"
                      style={{
                        background: theme.surfaceAlt,
                        color: theme.textMuted,
                        border: `1px solid ${theme.border}`,
                        borderRadius: 8,
                        padding: 7,
                        display: "grid",
                        placeItems: "center",
                      }}
                    >
                      <Mail size={14} />
                    </a>
                    <button
                      type="button"
                      onClick={() => handleCopyInvite(inv)}
                      title="Copy invite message"
                      style={{
                        background: theme.surfaceAlt,
                        color: copiedEmail === inv.email ? "#16A34A" : theme.textMuted,
                        border: `1px solid ${theme.border}`,
                        borderRadius: 8,
                        padding: 7,
                        cursor: "pointer",
                        display: "grid",
                        placeItems: "center",
                      }}
                    >
                      {copiedEmail === inv.email ? <Check size={14} /> : <Copy size={14} />}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRevoke(inv)}
                      title="Revoke access"
                      style={{
                        background: theme.surfaceAlt,
                        color: "#EF4444",
                        border: `1px solid ${theme.border}`,
                        borderRadius: 8,
                        padding: 7,
                        cursor: "pointer",
                        display: "grid",
                        placeItems: "center",
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
