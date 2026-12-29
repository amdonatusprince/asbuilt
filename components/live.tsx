"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Loads the page again when something in the inbox changed. It rests while the tab is hidden. */
export function Live({ version }: { version: string }) {
  const router = useRouter();
  useEffect(() => {
    let stopped = false;
    const look = async () => {
      if (document.hidden) return;
      const reply = await fetch("/requests/pulse", { cache: "no-store" }).catch(() => null);
      if (!stopped && reply?.ok && (await reply.text()) !== version) router.refresh();
    };
    const timer = setInterval(look, 2500);
    document.addEventListener("visibilitychange", look);
    return () => { stopped = true; clearInterval(timer); document.removeEventListener("visibilitychange", look); };
  }, [version, router]);
  return null;
}
