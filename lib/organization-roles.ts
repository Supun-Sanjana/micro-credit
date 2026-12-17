export function canManageOrganization(role: unknown): boolean {
  return role === "SYSTEM_ADMIN" || role === "HEAD_OFFICE" || role === "ADMIN"
}

export function canManageSavingsAccounts(role: unknown): boolean {
  return canManageOrganization(role) || role === "BRANCH_MANAGER"
}

export const organizationRoleLabels: Record<string, string> = {
  SYSTEM_ADMIN: "System Admin",
  ADMIN: "System Admin",
  HEAD_OFFICE: "Head Office",
  ACCOUNTANT: "Accountant",
  BRANCH_MANAGER: "Branch Manager",
  FIELD_OFFICER: "Field Officer",
  USER: "Field Officer",
}
