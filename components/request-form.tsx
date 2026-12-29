"use client";

import { XIcon } from "lucide-react";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { submitRequest, writeAgain } from "@/app/request-actions";
import { ActionForm } from "@/components/action-form";
import { Field } from "@/components/field";
import { TextArea } from "@/components/request-panel";
import { Button } from "@/components/ui/button";

const MAX = 3;
type Photo = { blob: Blob; preview: string };

/** Redraws the photo smaller. That also leaves out hidden details, such as where it was taken. */
async function shrink(file: File): Promise<Photo> {
  const image = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  for (const [size, quality] of [[1600, 0.8], [1200, 0.6]]) {
    const scale = Math.min(1, size / Math.max(image.width, image.height));
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
    if (blob && blob.size <= 1_300_000) return { blob, preview: canvas.toDataURL("image/jpeg", 0.4) };
  }
  throw new Error("too large");
}

export function RequestForm({ slug }: { slug: string }) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const picker = useRef<HTMLInputElement>(null);
  const label = useId();

  async function add(files: File[]) {
    const room = MAX - photos.length;
    if (files.length > room) toast.error(`You can add ${MAX} photos.`);
    const done = await Promise.allSettled(files.slice(0, room).map(shrink));
    if (done.some((row) => row.status === "rejected")) toast.error("A photo couldn't be read. Choose another one.");
    setPhotos((now) => [...now, ...done.flatMap((row) => (row.status === "fulfilled" ? [row.value] : []))].slice(0, MAX));
  }

  return (
    <ActionForm className="flex flex-col gap-6" action={(data) => { photos.forEach((photo, index) => data.append("photos", photo.blob, `photo-${index + 1}.jpg`)); return submitRequest(data); }}>
      {(pending) => (
        <>
          <input type="hidden" name="slug" value={slug} />
          {/* People never see this field. Programs that send spam fill it in. */}
          <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
          <Field label="What do you need?" name="subject" required maxLength={120} autoComplete="off" />
          <TextArea id="message" name="message" label="Details" className="min-h-40" required maxLength={5000} />
          <div className="flex flex-col gap-3">
            <span id={label} className="font-bold">Photos (optional)</span>
            {photos.length > 0 && (
              <ul className="flex flex-wrap gap-3">
                {photos.map((photo, index) => (
                  <li key={photo.preview} className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element -- A preview made in the browser. */}
                    <img src={photo.preview} alt={`Photo ${index + 1}`} className="size-28 object-cover" />
                    <Button type="button" size="icon" className="absolute top-0 right-0" aria-label={`Remove photo ${index + 1}`} onClick={() => setPhotos((now) => now.filter((row) => row !== photo))}><XIcon /></Button>
                  </li>
                ))}
              </ul>
            )}
            <input ref={picker} type="file" accept="image/*" multiple className="hidden" aria-labelledby={label} onChange={(event) => { const files = [...(event.target.files ?? [])]; event.target.value = ""; void add(files); }} />
            {photos.length < MAX && <Button type="button" variant="outline" className="self-start" onClick={() => picker.current?.click()}>Add photo</Button>}
          </div>
          <div className="grid gap-6 sm:grid-cols-2">
            <Field label="Your name" name="name" required maxLength={80} autoComplete="name" />
            <Field label="Email" name="email" type="email" required maxLength={254} autoComplete="email" />
            <Field label="Company (optional)" name="company" maxLength={120} autoComplete="organization" />
            <Field label="Phone (optional)" name="phone" type="tel" maxLength={40} autoComplete="tel" />
          </div>
          <Button type="submit" className="h-12 self-start px-6" disabled={pending} aria-busy={pending}>Send request</Button>
        </>
      )}
    </ActionForm>
  );
}

export function WriteAgain({ token }: { token: string }) {
  const [sent, setSent] = useState(0);
  return (
    <ActionForm key={sent} action={writeAgain} onDone={() => setSent(sent + 1)} className="flex flex-col gap-4">
      {(pending) => (
        <>
          <input type="hidden" name="token" value={token} />
          <TextArea id="message" name="message" label="Add something" required maxLength={5000} />
          <Button type="submit" variant="outline" className="self-start" disabled={pending} aria-busy={pending}>Send message</Button>
        </>
      )}
    </ActionForm>
  );
}
