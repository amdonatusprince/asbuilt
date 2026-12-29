"use client";

import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";

export default function AppError() {
  return (
    <Page>
      <PageHeader title="This page couldn't be loaded" />
      <Button className="self-start" onClick={() => window.location.reload()}>Reload page</Button>
    </Page>
  );
}
