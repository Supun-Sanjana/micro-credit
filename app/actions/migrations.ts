"use server"
import { createHash } from "node:crypto"
import { addDays, addMonths } from "date-fns"

import { getScopedDal } from "@/lib/dal"
import { canManageOrganization } from "@/lib/organization-roles"
import { Prisma } from "@prisma/client"
import { getAccountByCode, postJournalEntry } from "@/lib/accounting"
import { defaultChart } from "@/lib/default-chart-of-accounts"
import { parseCsv } from "@/lib/csv"
import { formatMemberNumber, nextMemberSequences } from "@/lib/member-number"
import { revalidatePath } from "next/cache"
import prisma from "@/lib/prisma"

async function authorizeMigration() {
  const dal = await getScopedDal()
  if (!canManageOrganization(dal.role)) throw new Error("Ask an administrator to run data migrations.")
  return dal
}

type MemberCsvRow = {
  rowNumber: number
  data: Record<string, string>
  errors: string[]
}

function readMemberRows(csvText: string) {
  const [header, ...records] = parseCsv(csvText)
  if (!header || !records.length) throw new Error("Add a header and at least one member row.")
  const columns = header.cells.map(value => value.toLowerCase())
  if (new Set(columns).size !== columns.length) throw new Error("Remove duplicate column names from the header.")
  const missing = ["name", "nic", "centrecode"].filter(key => !columns.includes(key))
  if (missing.length) throw new Error("Add the required columns " + missing.join(", ") + ".")
  return records.map(record => ({
    rowNumber: record.line,
    data: Object.fromEntries(columns.map((key, index) => [key, record.cells[index] ?? ""])),
    errors: record.cells.length === columns.length ? [] : ["Column count differs from the header"],
  }))
}

async function validateMemberRows(db: Prisma.TransactionClient, organizationId: string, rows: MemberCsvRow[]) {
  const codes = [...new Set(rows.map(row => row.data.centrecode).filter(Boolean))]
  const nics = [...new Set(rows.map(row => row.data.nic).filter(Boolean))]
  const [centres, existing] = await Promise.all([
    db.centre.findMany({
      where: { centreCode: { in: codes }, branch: { organizationId } },
      select: { id: true, centreCode: true, branch: { select: { code: true } } },
    }),
    db.member.findMany({
      where: { organizationId, nic: { in: nics, mode: "insensitive" } },
      select: { nic: true },
    }),
  ])
  const existingNics = new Set(existing.map(member => member.nic?.toUpperCase()))
  const seenNics = new Set<string>()
  return rows.map(({ rowNumber, data, errors: initialErrors }) => {
    const errors = [...initialErrors]
    const nic = data.nic?.toUpperCase()
    if (!data.name) errors.push("Missing name")
    if (!nic) errors.push("Missing NIC")
    else if (existingNics.has(nic)) errors.push("This NIC is already registered")
    else if (seenNics.has(nic)) errors.push("Duplicate NIC in this file")
    const matches = centres.filter(centre =>
      centre.centreCode === data.centrecode && (!data.branchcode || centre.branch.code === data.branchcode)
    )
    if (!data.centrecode) errors.push("Missing centreCode")
    else if (!matches.length) errors.push("Centre code was not found. Check centreCode and branchCode.")
    else if (matches.length > 1) errors.push("Centre code is shared by multiple branches. Add branchCode.")
    if (!errors.length) seenNics.add(nic)
    return { rowNumber, data, errors, valid: errors.length === 0, centre: matches[0] }
  })
}

export async function previewMemberMigration(csvText: string) {
  let rows: MemberCsvRow[]
  try {
    rows = readMemberRows(csvText)
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Check the CSV format and try again." }
  }

  try {
    const dal = await authorizeMigration()
    const validated = await validateMemberRows(prisma, dal.organizationId, rows)
    const valid = validated.filter(row => row.valid).length
    return { total: rows.length, valid, errors: rows.length - valid, rows: validated.map(({ centre, ...row }) => row) }
  } catch (error) {
    console.error("[Member migration] Preview failed", error)
    return { error: "Could not validate this file. Check your administrator access and try again." }
  }
}

export async function executeMemberMigration(csvText: string, selectedLines: number[]) {
  try {
    const { organizationId } = await authorizeMigration()
    const selected = new Set(selectedLines)
    const rows = readMemberRows(csvText).filter(row => selected.has(row.rowNumber))
    if (!rows.length || rows.length !== selected.size) return { error: "Preview the file again before importing." }

    const result = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id = ${organizationId} FOR UPDATE`
      const validated = await validateMemberRows(tx, organizationId, rows)
      const invalid = validated.find(row => !row.valid)
      if (invalid) {
        return { error: "Line " + invalid.rowNumber + " needs attention. " + invalid.errors.join(". ") + ". Preview the file again." }
      }

      const codes = [...new Set(validated.map(row => row.centre.centreCode))]
      const existing = await tx.member.findMany({
        where: { organizationId, OR: codes.map(code => ({ memberNumber: { startsWith: code + "/" } })) },
        select: { memberNumber: true },
      })
      const nextByCode = nextMemberSequences(existing)

      const data = validated.map(({ data, centre }) => {
        const sequence = nextByCode.get(centre.centreCode) ?? 1
        nextByCode.set(centre.centreCode, sequence + 1)
        return {
          organizationId,
          centreId: centre.id,
          memberNumber: formatMemberNumber(centre.centreCode, sequence),
          name: data.name,
          nic: data.nic,
          contact1: data.contact || null,
          address: data.address || null,
        }
      })
      const { count } = await tx.member.createMany({ data })
      return { success: true, imported: count }
    }, { timeout: 30000 })

    if (result.success) {
      revalidatePath("/app/members")
      revalidatePath("/app/dashboard")
    }
    return result
  } catch (error) {
    console.error("[Member migration] Import failed", error)
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { error: "A member number was taken during the import. Preview the file again and retry." }
    }
    return { error: "Could not confirm the import. Preview the file again to check which members are already registered." }
  }
}

export async function previewLoanMigration(csvText: string) {
  const dal = await authorizeMigration()
  
  const lines = csvText.split("\n").map(l => l.trim()).filter(l => l.length > 0)
  if (lines.length < 2) throw new Error("CSV must contain a header and at least one row.")
  
  const headers = lines[0].toLowerCase().split(",")
  const rows = lines.slice(1).map(line => {
    const values = line.split(",")
    const row: any = {}
    headers.forEach((h, i) => { row[h.trim()] = values[i]?.trim() })
    return row
  })

  const nics = [...new Set(rows.map(r => r.membernic).filter(Boolean))] as string[]
  const members = await dal.prisma.member.findMany({
    where: { nic: { in: nics }, organizationId: dal.organizationId }
  })
  const validNics = new Set(members.map(m => m.nic))

  const products = await dal.prisma.loanProduct.findMany({ where: { organizationId: dal.organizationId } })
  const validProducts = new Set(products.map(p => p.name))

  const results = rows.map((row, index) => {
    const errors = []
    if (!row.membernic) errors.push("Missing memberNic")
    else if (!validNics.has(row.membernic)) errors.push(`Member NIC not found: ${row.membernic}`)
    
    if (!row.productname) errors.push("Missing productName")
    else if (!validProducts.has(row.productname)) errors.push(`Product not found: ${row.productname}`)

    if (!row.loanamount || isNaN(Number(row.loanamount))) errors.push("Invalid loanAmount")
    if (!row.outstanding || isNaN(Number(row.outstanding))) errors.push("Invalid outstanding")
    if (!row.weeksremaining || isNaN(Number(row.weeksremaining))) errors.push("Invalid weeksRemaining")
    
    return { rowNumber: index + 2, data: row, errors, valid: errors.length === 0 }
  })

  return { total: results.length, valid: results.filter(r => r.valid).length, errors: results.filter(r => !r.valid).length, rows: results }
}

export async function executeLoanMigration(validRows: Record<string, string | undefined>[]) {
  try {
    const { organizationId } = await authorizeMigration()
    if (!validRows.length) return { error: "Preview the file again before importing." }

    const rows = validRows.map(row => ({
      memberNic: row.membernic,
      productName: row.productname,
      loanAmount: new Prisma.Decimal(row.loanamount ?? NaN),
      outstanding: new Prisma.Decimal(row.outstanding ?? NaN),
      weeksRemaining: Number(row.weeksremaining),
      grantedDate: row.granteddate || "",
    }))
    if (rows.some(row => !row.memberNic || !row.productName ||
      !row.loanAmount.isFinite() || row.loanAmount.lte(0) || row.loanAmount.gte(1e10) || row.loanAmount.decimalPlaces() > 2 ||
      !row.outstanding.isFinite() || row.outstanding.lte(0) || row.outstanding.gte(1e10) || row.outstanding.decimalPlaces() > 2 ||
      !Number.isInteger(row.weeksRemaining) || row.weeksRemaining < 1 ||
      (row.grantedDate && !Number.isFinite(Date.parse(row.grantedDate))))) {
      return { error: "Check that each loan has a borrower, product, positive amounts, whole remaining instalments, and a valid grant date if supplied." }
    }
    const sourceId = createHash("sha256").update(JSON.stringify(rows.map(row => JSON.stringify(row)).sort())).digest("hex")

    return await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id = ${organizationId} FOR UPDATE`
      const previous = await tx.journalEntry.findUnique({
        where: { organizationId_sourceType_sourceId: { organizationId, sourceType: "LOAN_IMPORT", sourceId } },
      })
      if (previous) return { error: "These loans were already imported from this batch. Check the loan portfolio for the existing records." }

      const [members, products] = await Promise.all([
        tx.member.findMany({
          where: { organizationId, nic: { in: rows.flatMap(row => row.memberNic ? [row.memberNic] : []) } },
          select: { id: true, nic: true, centre: { select: { branchId: true } } },
        }),
        tx.loanProduct.findMany({ where: { organizationId } }),
      ])
      const matchedRows = rows.map(row => ({
        ...row,
        members: members.filter(member => member.nic === row.memberNic),
        products: products.filter(product => product.name === row.productName),
      }))
      if (matchedRows.some(row => row.members.length !== 1 || row.products.length !== 1)) {
        return { error: "Each row needs exactly one matching member and loan product. Check the records and preview the file again." }
      }
      if (matchedRows.some(row => row.weeksRemaining > row.products[0].numberOfWeeks || row.products[0].repaymentFrequency === "CUSTOM")) {
        return { error: "Check that remaining instalments fit the product term and that each product uses a supported repayment frequency." }
      }

      const accountDefinitions = [
        ...defaultChart.filter(account => account.code === "1100"),
        { code: "3900", name: "Opening Balances / Migration", type: "EQUITY" as const },
      ]
      const accounts = await tx.chartOfAccount.findMany({ where: { organizationId, code: { in: ["1100", "3900"] } } })
      if (accounts.some(account => !account.isActive || account.type !== accountDefinitions.find(definition => definition.code === account.code)?.type)) {
        return { error: "Ask an accountant to check that accounts 1100 and 3900 are active and use the correct account types." }
      }
      await tx.chartOfAccount.createMany({
        data: accountDefinitions.map(account => ({ ...account, organizationId })),
        skipDuplicates: true,
      })
      const receivable = await getAccountByCode(organizationId, "1100", tx)
      const equity = await getAccountByCode(organizationId, "3900", tx)

      const now = new Date()
      let totalValue = new Prisma.Decimal(0)
      for (const row of matchedRows) {
        const [member] = row.members
        const [product] = row.products
        const weeklyRental = row.outstanding.dividedBy(row.weeksRemaining).toDecimalPlaces(2)
        const totalPaid = Prisma.Decimal.max(row.loanAmount.minus(row.outstanding), 0)
        let scheduledDate = now
        const schedule = Array.from({ length: row.weeksRemaining }, (_, index) => {
          if (product.repaymentFrequency === "MONTHLY") scheduledDate = addMonths(scheduledDate, 1)
          else scheduledDate = addDays(scheduledDate, product.repaymentFrequency === "DAILY" ? 1 : product.repaymentFrequency === "BIWEEKLY" ? 14 : 7)
          return {
            instalmentNumber: product.numberOfWeeks - row.weeksRemaining + index + 1,
            scheduledDate,
            scheduledAmount: weeklyRental,
          }
        })
        await tx.loan.create({
          data: {
            memberId: member.id,
            loanProductId: product.id,
            loanType: product.loanType,
            loanAmount: row.loanAmount,
            weeklyRental,
            numberOfWeeks: product.numberOfWeeks,
            totalReceivable: row.loanAmount,
            grantedDate: row.grantedDate ? new Date(row.grantedDate) : now,
            status: "ACTIVE",
            verificationStatus: "VERIFIED",
            outstanding: row.outstanding,
            totalPaid,
            repaymentSchedule: { createMany: { data: schedule } },
          },
        })
        totalValue = totalValue.add(row.outstanding)
      }

      const branches = [...new Set(matchedRows.map(row => row.members[0].centre.branchId))]
      await postJournalEntry({
        tx,
        organizationId,
        branchId: branches.length === 1 ? branches[0] : undefined,
        entryDate: now,
        reference: `MIGRATE-${sourceId.slice(0, 12)}`,
        description: "Legacy Loan Migration Batch",
        sourceType: "LOAN_IMPORT",
        sourceId,
        lines: [
          { accountId: receivable.id, debit: totalValue, credit: 0 },
          { accountId: equity.id, debit: 0, credit: totalValue },
        ],
      })
      return { success: true, imported: rows.length, totalValue: totalValue.toNumber() }
    }, { timeout: 30000 })
  } catch (error) {
    console.error("[Loan migration] Import failed", error)
    return { error: "Could not complete the loan import. Preview the file again before retrying." }
  }
}
