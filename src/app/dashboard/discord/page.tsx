import type { Metadata } from "next";
import { sectionTitles } from "@/components/admin/dashboard/constants";
import { Discord } from "@/components/admin/dashboard/sections/Discord";

// The root layout appends "| Kasa Kai Admin"; sectionTitles keeps the tab and
// the topbar breadcrumb reading the same name.
export const metadata: Metadata = { title: sectionTitles.discord };

export default function DiscordPage() {
  return <Discord />;
}
