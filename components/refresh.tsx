"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Checks for an answer while the customer waits on the page. */
export function Refresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) router.refresh(); }, 6000);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
