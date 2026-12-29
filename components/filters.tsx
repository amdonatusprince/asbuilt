"use client";

import { SearchIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export function FilterTabs({ label, tabs }: { label: string; tabs: { href: string; label: string; current: boolean }[] }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-1">
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab.current ? "page" : undefined}
          className="flex h-11 items-center px-3 font-bold text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:bg-background aria-[current=page]:text-foreground"
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

/** Keeps the search in the URL and returns to the first page. */
export function SearchField({ label }: { label: string }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [value, setValue] = useState(params.get("search") ?? "");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function go(next: string) {
    clearTimeout(timer.current);
    const query = new URLSearchParams(params);
    query.delete("page");
    if (next.trim()) query.set("search", next.trim());
    else query.delete("search");
    router.replace(query.size ? `${path}?${query}` : path, { scroll: false });
  }

  return (
    <form role="search" className="relative w-full min-w-0 flex-1" onSubmit={(event) => { event.preventDefault(); go(value); }}>
      <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input
        type="search"
        name="search"
        aria-label={label}
        placeholder={label}
        maxLength={80}
        value={value}
        className="pl-9"
        onChange={(event) => {
          const next = event.target.value;
          setValue(next);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => go(next), 300);
        }}
      />
    </form>
  );
}

/** Keeps the choice in the URL and returns to the first page. */
export function FilterSelect({ label, name, all, options }: { label: string; name: string; all: string; options: string[] }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  return (
    <Select
      aria-label={label}
      value={params.get(name) ?? ""}
      className="sm:w-48"
      onChange={(event) => {
        const query = new URLSearchParams(params);
        query.delete("page");
        if (event.target.value) query.set(name, event.target.value);
        else query.delete(name);
        router.replace(query.size ? `${path}?${query}` : path, { scroll: false });
      }}
    >
      <option value="">{all}</option>
      {options.map((option) => <option key={option}>{option}</option>)}
    </Select>
  );
}
