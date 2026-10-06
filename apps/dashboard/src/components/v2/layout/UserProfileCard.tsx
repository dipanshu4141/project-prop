"use client";

import { LogOut } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiPost } from "@/lib/api";

type Props = {
  mobileCompact?: boolean;
  collapsed?: boolean;
  onClick?: () => void;
};

function initials(name?: string | null, email?: string | null): string {
  if (name) return name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  if (email) return email[0].toUpperCase();
  return "?";
}

export function UserProfileCard({ mobileCompact = false, collapsed = false, onClick }: Props) {
  const { user, workspace, logout } = useAuth();

  const handleLogout = () => {
    apiPost("/auth/logout", {}).catch(() => {}).finally(() => {
      logout();
      window.location.href = "/login";
    });
  };

  const avatar = initials(user?.name, user?.email);
  const displayName = user?.name ?? user?.email ?? "You";
  const roleLabel = workspace?.role ? workspace.role.charAt(0) + workspace.role.slice(1).toLowerCase() : "Member";

  const avatarEl = (size: string) => (
    <span className={`flex ${size} flex-shrink-0 items-center justify-center rounded-full bg-emerald-500 text-[12px] font-bold text-white`}>
      {avatar}
    </span>
  );

  /* ── Mobile: avatar only — never logs out on tap ── */
  if (mobileCompact) {
    if (!onClick) return avatarEl("h-9 w-9");
    return (
      <button onClick={onClick} aria-label="Account menu" className="rounded-full">
        {avatarEl("h-9 w-9")}
      </button>
    );
  }

  /* ── Desktop collapsed: avatar with logout on click ── */
  if (collapsed) {
    return (
      <button onClick={handleLogout} title="Log out" aria-label="Log out" className="mx-auto flex rounded-full">
        {avatarEl("h-9 w-9")}
      </button>
    );
  }

  /* ── Desktop expanded ── */
  return (
    <div className="flex items-center gap-3 rounded-xl px-2 py-1.5">
      {avatarEl("h-9 w-9")}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-semibold leading-tight text-white">{displayName}</p>
        <p className="text-[11px] text-white/40">{roleLabel}</p>
      </div>
      <button
        onClick={handleLogout}
        aria-label="Log out"
        className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-white/40 transition-colors hover:bg-white/10 hover:text-white"
      >
        <LogOut className="h-4 w-4" />
      </button>
    </div>
  );
}