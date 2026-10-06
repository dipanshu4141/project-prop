"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LucideIcon } from "lucide-react";

interface SidebarItemProps {
  href:       string;
  label:      string;
  icon:       LucideIcon;
  collapsed?: boolean;
  activeColor?: 'emerald' | 'indigo';
}

export function SidebarItem({ href, label, icon: Icon, collapsed, activeColor = 'emerald' }: SidebarItemProps) {
  const pathname = usePathname();
  const isActive = pathname === href || pathname.startsWith(href + "/");

  return (
    <Link
      href={href}
      title={collapsed ? label : undefined}
      aria-current={isActive ? "page" : undefined}
      className={[
        "group relative flex h-10 items-center rounded-xl text-[14px] font-medium transition-all duration-150",
        collapsed ? "justify-center" : "gap-3 px-3",
        isActive ? "bg-white/10 text-white" : "text-white/55 hover:bg-white/[0.06] hover:text-white",
      ].join(" ")}
    >
      <span
        className={[
          "absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full transition-opacity duration-150",
          activeColor === 'indigo' ? 'bg-indigo-400' : 'bg-emerald-400',
          isActive ? "opacity-100" : "opacity-0 group-hover:opacity-30",
        ].join(" ")}
      />
      <Icon
        className={[
          "h-[18px] w-[18px] flex-shrink-0 transition-colors duration-150",
          isActive ? (activeColor === 'indigo' ? 'text-indigo-400' : 'text-emerald-400') : "text-white/50 group-hover:text-white/80",
        ].join(" ")}
        strokeWidth={1.75}
      />
      {!collapsed && <span className="truncate">{label}</span>}
    </Link>
  );
}