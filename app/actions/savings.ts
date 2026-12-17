"use server"

import { getCurrentOrganizationUser } from "@/lib/current-organization-user"
import prisma from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { Prisma, SavingsType, SavingsTransactionType } from "@prisma/client"
import { postJournalEntry } from "@/lib/accounting"
import { getSavingsLedgerAccounts, SavingsLedgerConfigurationError } from "@/lib/savings-ledger"
import { canManageOrganization, canManageSavingsAccounts } from "@/lib/organization-roles"
import { ensureActiveSubscription } from "@/lib/subscription"

async function getSession() {
  const user = await getCurrentOrganizationUser()
  if (!user?.organizationId || !user.isActive) throw new Error("You need an active organization account.")
  await ensureActiveSubscription(user.organizationId)
  return { user, organizationId: user.organizationId }
}

export async function getSavingsProducts() {
  const session = await getSession()
  const orgId = session.organizationId
  const products = await prisma.savingsProduct.findMany({
    where: { organizationId: orgId },
    orderBy: { createdAt: "desc" },
  })
  return products.map(p => ({ ...p, interestRate: p.interestRate.toString(), minimumBalance: p.minimumBalance.toString() }))
}

export async function createSavingsProduct(data: {
  name: string
  code: string
  type: SavingsType
  interestRate: number
  minimumBalance: number
  isActive?: boolean
}) {
  const session = await getSession()
  if (!canManageOrganization(session.user.role)) return { error: "Ask an administrator to manage savings products." }
  // @ts-ignore
  return _createSavingsProduct(data)
}
async function _createSavingsProduct(data: {
  name: string
  code: string
  type: SavingsType
  interestRate: number
  minimumBalance: number
  isActive?: boolean
}) {
  const session = await getSession()
  const orgId = session.organizationId

  const existing = await prisma.savingsProduct.findFirst({
    where: { organizationId: orgId, code: data.code },
  })
  if (existing) return { error: `Savings product with code ${data.code} already exists` }

  const product = await prisma.savingsProduct.create({
    data: {
      organizationId: orgId,
      name: data.name,
      code: data.code,
      type: data.type,
      interestRate: data.interestRate,
      minimumBalance: data.minimumBalance,
      isActive: data.isActive,
    },
  })

  await prisma.auditLog.create({
    data: { organizationId: orgId, userId: session.user.id, action: "CREATE", entityType: "SavingsProduct", entityId: product.id, after: JSON.stringify(product) },
  })

  revalidatePath("/app/savings-products")
  return { success: true, product: { ...product, interestRate: product.interestRate.toString(), minimumBalance: product.minimumBalance.toString() } }
}

export async function getMemberSavingsAccounts(memberId: string) {
  const session = await getSession()
  const orgId = session.organizationId

  const accounts = await prisma.savingsAccount.findMany({
    where: {
      memberId,
      organizationId: orgId,
      ...(["FIELD_OFFICER", "BRANCH_MANAGER"].includes(session.user.role)
        ? { member: { centre: { branchId: session.user.branchId ?? "" } } }
        : {}),
    },
    include: {
      product: true,
      transactions: {
        orderBy: { date: "desc" },
        take: 10,
      }
    },
    orderBy: {
      createdAt: 'desc'
    }
  });
  return accounts.map(a => ({
    ...a,
    balance: a.balance.toString(),
    product: { ...a.product, interestRate: a.product.interestRate.toString(), minimumBalance: a.product.minimumBalance.toString() },
    transactions: a.transactions.map(t => ({ ...t, amount: t.amount.toString() }))
  }))
}

export async function openSavingsAccount(data: {
  memberId: string
  savingsProductId: string
  accountNumber: string
}) {
  const session = await getSession()
  if (!canManageSavingsAccounts(session.user.role)) return { error: "Ask a branch manager or administrator to open this account." }
  const orgId = session.organizationId
  const accountNumber = data.accountNumber.trim()
  if (!accountNumber) return { error: "Enter an account number." }
  const [member, product] = await Promise.all([
    prisma.member.findFirst({
      where: { id: data.memberId, organizationId: orgId, ...(session.user.role === "BRANCH_MANAGER"
        ? { centre: { branchId: session.user.branchId ?? "" } }
        : {}) },
      select: { id: true },
    }),
    prisma.savingsProduct.findFirst({
      where: { id: data.savingsProductId, organizationId: orgId, isActive: true },
      select: { id: true },
    }),
  ])
  if (!member || !product) return { error: "Choose a member and an active savings product you can access." }

  const existing = await prisma.savingsAccount.findFirst({
    where: { organizationId: orgId, accountNumber },
  })
  if (existing) return { error: `Account number ${data.accountNumber} already exists` }

  const account = await prisma.savingsAccount.create({
    data: {
      organizationId: orgId,
      memberId: data.memberId,
      savingsProductId: data.savingsProductId,
      accountNumber,
    },
  })

  await prisma.auditLog.create({
    data: { organizationId: orgId, userId: session.user.id, action: "CREATE", entityType: "SavingsAccount", entityId: account.id, after: JSON.stringify(account) },
  })

  revalidatePath(`/app/members/${data.memberId}`)
  return { success: true, account: { ...account, balance: account.balance.toString() } }
}

export async function postSavingsTransaction(data: {
  accountId: string
  type: SavingsTransactionType
  amount: number
  notes?: string
  reference?: string
}) {
  const session = await getSession()
  if (!canManageSavingsAccounts(session.user.role)) {
    return { error: "Ask a branch manager or administrator to post this transaction." }
  }
  const orgId = session.organizationId
  const branchId = session.user.role === "BRANCH_MANAGER" ? session.user.branchId : undefined
  if (session.user.role === "BRANCH_MANAGER" && !branchId) {
    return { error: "Your account needs a branch assignment before you can post savings transactions." }
  }

  if (!Object.values(SavingsTransactionType).includes(data.type)) {
    return { error: "Choose a valid savings transaction type." }
  }
  if (!Number.isFinite(data.amount) || data.amount <= 0 || data.amount >= 1e12) {
    return { error: "Enter a positive amount below LKR 1 trillion." }
  }
  const amount = new Prisma.Decimal(data.amount)
  if (amount.decimalPlaces() > 2) return { error: "Enter an amount with up to two decimal places." }
  if (data.reference && !/^[\da-f-]{36}$/i.test(data.reference)) {
    return { error: "Reload savings and try submitting the transaction again." }
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const eligible = await tx.savingsAccount.findFirst({
        where: { id: data.accountId, organizationId: orgId, member: { organizationId: orgId, ...(branchId ? { centre: { branchId } } : {}) } },
        select: { id: true },
      })
      if (!eligible) return { error: "Savings account was not found in your area of access." }

      await tx.$queryRaw`SELECT id FROM "SavingsAccount"
        WHERE id = ${data.accountId} AND "organizationId" = ${orgId} FOR UPDATE`
      const account = await tx.savingsAccount.findUnique({
        where: { id: data.accountId, organizationId: orgId },
        include: { member: { include: { centre: true } }, product: true },
      })
      if (!account) return { error: "Savings account was not found." }

      if (data.reference) {
        const existing = await tx.savingsTransaction.findUnique({
          where: { organizationId_reference: { organizationId: orgId, reference: data.reference } },
        })
        if (existing) {
          if (existing.savingsAccountId !== account.id || existing.type !== data.type || !existing.amount.eq(amount) ||
              (existing.notes ?? "") !== (data.notes ?? "")) {
            return { error: "This transaction reference was already used. Reload savings before posting again." }
          }
          return { trx: existing, memberId: account.memberId }
        }
      }

      if (account.status !== "ACTIVE") return { error: "Only active savings accounts accept transactions." }
      const increasesBalance = data.type === "DEPOSIT" || data.type === "INTEREST_POSTING"
      const newBalance = increasesBalance ? account.balance.add(amount) : account.balance.sub(amount)
      if (newBalance.isNegative()) return { error: "The balance is too low for this transaction." }
      if (data.type === "WITHDRAWAL" && newBalance.lt(account.product.minimumBalance)) {
        return { error: "This withdrawal would go below the product's minimum balance." }
      }
      if (newBalance.gte(1e12)) return { error: "The resulting balance exceeds the account limit." }

      const savingsCode = account.product.type === "COMPULSORY" ? "2000" : "2010"
      const offsetCode = data.type === "INTEREST_POSTING" ? "5200" : data.type === "FEE_DEDUCTION" ? "4030" : "1000"
      const { savingsLedger, offsetLedger } = await getSavingsLedgerAccounts(tx, orgId, savingsCode, offsetCode)

      const trx = await tx.savingsTransaction.create({
        data: {
          organizationId: orgId,
          savingsAccountId: account.id,
          type: data.type,
          amount,
          date: new Date(),
          notes: data.notes,
          reference: data.reference,
        },
      })
      await tx.savingsAccount.update({ where: { id: account.id }, data: { balance: newBalance } })
      await postJournalEntry({
        organizationId: orgId,
        branchId: account.member.centre.branchId,
        entryDate: trx.date,
        reference: "SAVINGS-" + trx.id,
        description: "Savings " + data.type + " for account " + account.accountNumber,
        sourceType: "SavingsTransaction",
        sourceId: trx.id,
        tx,
        lines: [
          { accountId: increasesBalance ? offsetLedger.id : savingsLedger.id, debit: amount, credit: 0 },
          { accountId: increasesBalance ? savingsLedger.id : offsetLedger.id, debit: 0, credit: amount },
        ],
      })

      return { trx, memberId: account.memberId }
    })

    if (!result.trx) return { error: result.error }
    revalidatePath("/app/members/" + result.memberId)
    revalidatePath("/app/accounting")
    revalidatePath("/app/dashboard")
    return { success: true, transaction: { ...result.trx, amount: result.trx.amount.toString() } }
  } catch (error) {
    if (error instanceof SavingsLedgerConfigurationError) return { error: error.message }
    console.error("[Savings] Posting failed", error)
    return { error: "Could not confirm this transaction. Check the account history or retry the same submission." }
  }
}
export async function updateSavingsProduct(id: string, data: {
  name: string
  code: string
  type: SavingsType
  interestRate: number
  minimumBalance: number
  isActive: boolean
}) {
  const session = await getSession()
  if (!canManageOrganization(session.user.role)) return { error: "Ask an administrator to manage savings products." }
  // @ts-ignore
  return _updateSavingsProduct(id, data)
}

async function _updateSavingsProduct(id: string, data: {
  name: string
  code: string
  type: SavingsType
  interestRate: number
  minimumBalance: number
  isActive: boolean
}) {
  const session = await getSession()
  const orgId = session.organizationId

  const existingCode = await prisma.savingsProduct.findFirst({
    where: { organizationId: orgId, code: data.code, id: { not: id } },
  })
  if (existingCode) return { error: "Savings product code " + data.code + " is already in use." }

  const product = await prisma.savingsProduct.update({
    where: { id, organizationId: orgId },
    data: {
      name: data.name,
      code: data.code,
      type: data.type,
      interestRate: data.interestRate,
      minimumBalance: data.minimumBalance,
      isActive: data.isActive,
    },
  })

  await prisma.auditLog.create({
    data: { organizationId: orgId, userId: session.user.id, action: "UPDATE", entityType: "SavingsProduct", entityId: product.id, after: JSON.stringify(product) },
  })

  revalidatePath("/app/savings-products")
  return { success: true, product: { ...product, interestRate: product.interestRate.toString(), minimumBalance: product.minimumBalance.toString() } }
}

export async function deleteSavingsProduct(id: string) {
  const session = await getSession()
  if (!canManageOrganization(session.user.role)) return { error: "Ask an administrator to manage savings products." }
  // @ts-ignore
  return _deleteSavingsProduct(id)
}

async function _deleteSavingsProduct(id: string) {
  const session = await getSession()
  const orgId = session.organizationId

  // check if any accounts are using it
  const accounts = await prisma.savingsAccount.count({
    where: { savingsProductId: id }
  })
  if (accounts > 0) {
    return { error: "This product has savings accounts. Deactivate it to prevent new accounts." }
  }

  await prisma.savingsProduct.delete({
    where: { id, organizationId: orgId }
  })

  await prisma.auditLog.create({
    data: { organizationId: orgId, userId: session.user.id, action: "DELETE", entityType: "SavingsProduct", entityId: id },
  })

  revalidatePath("/app/savings-products")
  return { success: true }
}
