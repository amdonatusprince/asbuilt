"use client";

import { FileTextIcon, InboxIcon, PlugIcon, RepeatIcon, RouteIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/requests", label: "Requests", icon: InboxIcon },
  { href: "/routines", label: "Routines", icon: RepeatIcon },
  { href: "/work", label: "Work", icon: FileTextIcon },
  { href: "/recipes", label: "Recipes", icon: RouteIcon },
  { href: "/connections", label: "Apps", icon: PlugIcon },
];

function useItems() {
  const path = usePathname();
  return ITEMS.map((item) => ({ ...item, current: path === item.href || path.startsWith(`${item.href}/`) ? ("page" as const) : undefined }));
}

export function TopNav() {
  return (
    <nav aria-label="Main" className="hidden gap-1 md:flex">
      {useItems().map(({ href, label, current }) => (
        <Link key={href} href={href} aria-current={current} className="flex h-11 items-center px-3 font-bold text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:bg-background aria-[current=page]:text-foreground">
          {label}
        </Link>
      ))}
    </nav>
  );
}

export function BottomNav() {
  return (
    <nav aria-label="Main" className="sticky bottom-0 z-40 grid grid-cols-5 bg-background pb-[env(safe-area-inset-bottom)] md:hidden">
      {useItems().map(({ href, label, icon: Icon, current }) => (
        <Link key={href} href={href} aria-current={current} className="flex h-16 min-w-0 flex-col items-center justify-center gap-1 text-xs font-bold text-muted-foreground focus-visible:outline-offset-[-2px] aria-[current=page]:text-foreground">
          <Icon className="size-5" aria-hidden />
          {label}
        </Link>
      ))}
    </nav>
  );
}
