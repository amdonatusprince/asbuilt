"use client";

import { ChevronDownIcon } from "lucide-react";
import Link from "next/link";
import { useTransition } from "react";
import { signOut } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const MENU = [["/contact-form", "Contact form"], ["/team", "Teams and people"], ["/clients", "Clients"]];

export function UserMenu({ name, workspace }: { name: string; workspace: string }) {
  const [pending, start] = useTransition();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" disabled={pending} className="-mr-4 h-12 min-w-0 shrink">
          <span className="flex min-w-0 flex-col items-end leading-5">
            <span className="max-w-full truncate">{name}</span>
            <span className="max-w-full truncate font-normal text-muted-foreground">{workspace}</span>
          </span>
          <ChevronDownIcon aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {MENU.map(([href, label]) => <DropdownMenuItem key={href} asChild className="h-11 px-3"><Link href={href}>{label}</Link></DropdownMenuItem>)}
        <DropdownMenuItem className="h-11 px-3" onSelect={() => start(async () => { await signOut(); })}>Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
