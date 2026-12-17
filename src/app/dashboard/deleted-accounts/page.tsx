import type { Metadata } from "next";
import { sectionTitles } from "@/components/admin/dashboard/constants";
import { DeletedAccounts } from "@/components/admin/dashboard/sections/DeletedAccounts";

// The root layout appends "| Kasa Kai Admin"; sectionTitles keeps the tab and
// the topbar breadcrumb reading the same name.
export const metadata: Metadata = { title: sectionTitles["deleted-accounts"] };

export default function DeletedAccountsPage() {
  return <DeletedAccounts />;
}
