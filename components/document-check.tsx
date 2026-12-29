"use client";

import { useId, useState } from "react";
import { Redline } from "@/components/redline";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { same } from "@/lib/engine/work";

const NAMES = ["name", "first", "second"] as const;
const LABEL = { name: "A value your team looks up", first: "In the first document", second: "In the second document" };

/** The same comparison Asbuilt runs on real work, in the visitor's browser, on the visitor's own words. */
export function DocumentCheck() {
  const id = useId();
  const [text, setText] = useState({ name: "", first: "", second: "" });
  const [trust, setTrust] = useState<"first" | "second" | null>(null);
  const [name, first, second] = NAMES.map((key) => text[key].trim());
  const ready = name && first && second;
  const agree = ready && (same("number", first, second) || same("text", first, second));
  const wrong = trust === "first" ? second : first;
  const right = trust === "first" ? first : second;

  const field = (key: (typeof NAMES)[number]) => (
    <div key={key} className="flex flex-col gap-2">
      <Label htmlFor={id + key} className="text-base leading-6">{LABEL[key]}</Label>
      <Input id={id + key} value={text[key]} maxLength={40} autoComplete="off" className="h-12 border-muted-foreground text-lg" onChange={(event) => { setText({ ...text, [key]: event.target.value }); setTrust(null); }} />
    </div>
  );

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
      <div className="flex flex-col gap-6">{NAMES.map(field)}</div>
      <div className="flex min-h-80 flex-col justify-between gap-8 bg-background p-6 md:p-10" aria-live="polite">
        {!ready ? <p className="text-statement text-pretty text-muted-foreground">Type a value and what two of your own documents say about it.</p> : agree ? (
          <><p className="font-serif text-statement break-words">{name}: {first}</p><p className="text-lg">Both documents agree, so there is nothing to correct.</p></>
        ) : trust ? (
          <>
            <p className="font-serif text-statement break-words">{name}: <Redline key={trust} from={wrong} to={right} /></p>
            <p className="text-lg text-pretty">Next time, Asbuilt would take {name} from the {trust} document, once the rule holds on your past work and a lead engineer approves it.</p>
          </>
        ) : (
          <>
            <p className="font-serif text-statement text-pretty break-words">Which one is right about {name}?</p>
            <div className="flex flex-wrap gap-3">
              {(["first", "second"] as const).map((key) => <Button key={key} variant="outline" className="h-12 max-w-full px-6 text-lg" onClick={() => setTrust(key)}><span className="truncate">{text[key]}</span></Button>)}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
