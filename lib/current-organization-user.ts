import "server-only"
import { cache } from "react"
import { redirect } from "next/navigation"
import { auth } from "@/auth"
import prisma from "@/lib/prisma"
import { canManageOrganization } from "@/lib/organization-roles"

export const getCurrentOrganizationUser = cache(async () => {
  const session = await auth()
  if (!session?.user?.organizationId || !session.user.id) return null
  const user = await prisma.user.findUnique({
    where: { id: session.user.id, organizationId: session.user.organizationId },
    select: { id: true, name: true, email: true, organizationId: true, role: true, branchId: true, isActive: true },
  })
  return user
})

export async function requireOrganizationManagerPage() {
  const user = await getCurrentOrganizationUser()
  if (!user) redirect("/app/login")
  if (!user.isActive || !canManageOrganization(user.role)) redirect("/app/dashboard")
  return user
}
