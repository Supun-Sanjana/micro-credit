import { requireOrganizationManagerPage } from "@/lib/current-organization-user"

export default async function OrganizationSettingsLayout({ children }: { children: React.ReactNode }) {
  await requireOrganizationManagerPage()
  return children
}
