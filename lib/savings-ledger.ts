import type { Prisma } from "@prisma/client"
import { defaultChart } from "@/lib/default-chart-of-accounts"

export class SavingsLedgerConfigurationError extends Error {}

export async function getSavingsLedgerAccounts(
  tx: Prisma.TransactionClient,
  organizationId: string,
  savingsCode: "2000" | "2010",
  offsetCode: "1000" | "5200" | "4030" = "1000",
) {
  const codes = [savingsCode, offsetCode]
  const defaults = defaultChart.filter(account => codes.some(code => code === account.code))
  const where = { organizationId, code: { in: codes } }
  let accounts = await tx.chartOfAccount.findMany({ where })
  const missing = defaults.filter(entry => !accounts.some(account => account.code === entry.code))
  if (missing.length) {
    await tx.chartOfAccount.createMany({
      data: missing.map(entry => ({ ...entry, organizationId })),
      skipDuplicates: true,
    })
    accounts = await tx.chartOfAccount.findMany({ where })
  }
  const savingsLedger = accounts.find(entry => entry.code === savingsCode)
  const offsetLedger = accounts.find(entry => entry.code === offsetCode)
  if (!savingsLedger?.isActive || !offsetLedger?.isActive || defaults.some(template =>
    accounts.find(entry => entry.code === template.code)?.type !== template.type
  )) {
    throw new SavingsLedgerConfigurationError(
      "Ask an accountant to check that ledger accounts " + savingsCode + " and " + offsetCode + " are active and use the standard account types."
    )
  }
  return { savingsLedger, offsetLedger }
}
