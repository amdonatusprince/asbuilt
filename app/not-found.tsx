import Image from "next/image";
import Link from "next/link";
import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <Page>
      <Link href="/" className="flex h-11 items-center self-start"><Image src="/brand/asbuilt-logo-white.svg" alt="Asbuilt" width={127} height={32} unoptimized /></Link>
      <PageHeader title="Page not found" />
      <p>The address may be wrong, or the page may have been removed.</p>
      <Button asChild className="self-start"><Link href="/">Go to Asbuilt</Link></Button>
    </Page>
  );
}
