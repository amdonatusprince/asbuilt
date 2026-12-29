"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

type Screen = { id: string; picture: string };
type Recorder = { active: string | null; screens: Screen[]; share: (id: string) => Promise<void>; stop: () => Promise<void> };
const Context = createContext<Recorder | null>(null);
export const useRecorder = () => useContext(Context)!;

const WIDTH = 160;
const HEIGHT = 90;
const FULL = 40;

/** How much of the screen is different, from 0 to 1. */
function difference(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  let changed = 0;
  for (let index = 0; index < a.length; index += 4) {
    if (Math.abs(a[index] - b[index]) + Math.abs(a[index + 1] - b[index + 1]) + Math.abs(a[index + 2] - b[index + 2]) > 48) changed += 1;
  }
  return changed / (a.length / 4);
}

const jpeg = (canvas: HTMLCanvasElement, quality: number) => new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));

/** Lives in the app frame, so a recording carries on from page to page. */
export function RecorderProvider({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [active, setActive] = useState<string | null>(null);
  const [screens, setScreens] = useState<Screen[]>([]);
  const end = useRef<(() => Promise<void>) | null>(null);

  const stop = useCallback(async () => { await end.current?.(); }, []);
  useEffect(() => () => { void end.current?.(); }, []);

  const share = useCallback(async (id: string) => {
    if (end.current) return;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 5 }, audio: false });
    } catch {
      toast.error("Your screen isn't shared. Try again and pick a tab or window.");
      return;
    }
    const video = document.createElement("video");
    video.muted = true;
    video.srcObject = stream;
    const small = document.createElement("canvas");
    small.width = WIDTH;
    small.height = HEIGHT;
    const look = small.getContext("2d", { willReadFrequently: true })!;
    const large = document.createElement("canvas");
    let kept: Uint8ClampedArray | null = null;
    let last: Uint8ClampedArray | null = null;
    let count = 0;
    let waited = 0;
    let busy: Promise<void> | null = null;

    async function save(frame: Uint8ClampedArray) {
      const scale = Math.min(1, 1280 / video.videoWidth);
      large.width = Math.round(video.videoWidth * scale);
      large.height = Math.round(video.videoHeight * scale);
      large.getContext("2d")!.drawImage(video, 0, 0, large.width, large.height);
      let blob = await jpeg(large, 0.7);
      if (blob && blob.size > 340_000) blob = await jpeg(large, 0.35);
      if (!blob) return;
      const reply = await fetch(`/recipes/record/${id}/steps`, { method: "POST", headers: { "content-type": "image/jpeg" }, body: blob }).catch(() => null);
      if (!reply?.ok) {
        const message = reply?.status === 409 ? ((await reply.json()) as { message: string }).message : "A screen couldn't be saved. Check your connection.";
        toast.error(message, { id: "screen" });
        return;
      }
      kept = frame;
      count += 1;
      const saved = (await reply.json()) as { id: string };
      setScreens((rows) => [...rows, { id: saved.id, picture: large.toDataURL("image/jpeg", 0.4) }]);
    }
    /** Keeps a screen once it has changed and settled, so half-loaded pages are left out. */
    async function check(final = false) {
      if (!video.videoWidth || count >= FULL) return;
      look.drawImage(video, 0, 0, WIDTH, HEIGHT);
      const frame = look.getImageData(0, 0, WIDTH, HEIGHT).data;
      const moving = last ? difference(frame, last) > 0.002 : true;
      last = frame;
      // Small changes matter less as the recording grows, so a long job still fits.
      const enough = final ? 0.0005 : 0.004 * (1 + count / 8);
      if (kept && difference(frame, kept) < enough) { waited = 0; return; }
      waited += 1;
      if (final || !moving || waited >= 4) { waited = 0; await save(frame); }
    }
    const run = (final = false) => (busy ??= check(final).catch(() => undefined).finally(() => { busy = null; }));

    const clock = new Worker("/tick.js");
    clock.onmessage = () => void run();
    end.current = async () => {
      end.current = null;
      clock.terminate();
      await busy;
      await run(true);
      stream.getTracks().forEach((track) => track.stop());
      setActive(null);
    };
    stream.getVideoTracks()[0].addEventListener("ended", () => void end.current?.());
    setScreens([]);
    setActive(id);
    await video.play().catch(() => undefined);
  }, []);

  const page = `/recipes/record/${active}`;
  return (
    <Context value={{ active, screens, share, stop }}>
      {active && path !== page && (
        <div role="status" className="bg-foreground text-background">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-6 px-4 py-2 md:px-8">
            <span>Recording your screen</span>
            <Button asChild variant="outline" className="text-foreground hover:bg-ground"><Link href={page}>Open recording</Link></Button>
          </div>
        </div>
      )}
      {children}
    </Context>
  );
}
