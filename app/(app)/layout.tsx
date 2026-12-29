import Image from "next/image";
import Link from "next/link";
import { BottomNav, TopNav } from "@/components/app-nav";
import { RecorderProvider } from "@/components/recorder";
import { UserMenu } from "@/components/user-menu";
import { requireUser } from "@/lib/server/session";

/** Reading documents and recordings can take a while. */
export const maxDuration = 300;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <RecorderProvider>
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:bg-background focus:p-3">Skip to content</a>
      <header>
        <div className="mx-auto flex h-20 w-full max-w-6xl items-center justify-between gap-4 px-4 md:px-8">
          <div className="flex items-center gap-8">
            <Link href="/requests" className="flex h-11 shrink-0 items-center"><Image src="/brand/asbuilt-logo-white.svg" alt="Asbuilt" width={111} height={28} priority unoptimized /></Link>
            <TopNav />
          </div>
          <UserMenu name={user.name} workspace={user.workspaceName} />
        </div>
      </header>
      <div id="content" tabIndex={-1} className="flex flex-1 flex-col outline-none">{children}</div>
      <BottomNav />
    </RecorderProvider>
  );
}
