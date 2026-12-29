import Image from "next/image";

/** The frame for pages customers see. The company comes first, and Asbuilt only signs at the foot. */
export function PublicPage({ company, title, children }: { company: string; title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 pt-8 pb-10 md:pt-16">
      <header className="flex flex-col gap-6">
        <p className="text-lg font-bold break-words">{company}</p>
        <h1 className="font-serif text-statement text-balance break-words">{title}</h1>
      </header>
      <main className="flex flex-1 flex-col gap-8">{children}</main>
      <footer className="flex items-center gap-3 text-muted-foreground">Handled with <Image src="/brand/asbuilt-logo-white.svg" alt="Asbuilt" width={79} height={20} unoptimized /></footer>
    </div>
  );
}
