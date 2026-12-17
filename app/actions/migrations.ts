"use server"
import { addDays, addMonths } from "date-fns"

import { getScopedDal } from "@/lib/dal"
import { canManageOrganization } from "@/lib/organization-roles"
import { Prisma } from "@prisma/client"
import { getAccountByCode } from "@/lib/accounting"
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

export async function executeLoanMigration(validRows: any[]) {
  const dal = await authorizeMigration()

  const members = await dal.prisma.member.findMany({
    where: { organizationId: dal.organizationId },
    include: { centre: true }
  })
  const memberMap = new Map(members.map(m => [m.nic, m]))

  const products = await dal.prisma.loanProduct.findMany({ where: { organizationId: dal.organizationId } })
  const productMap = new Map(products.map(p => [p.name, p]))

  let imported = 0
  let totalReceivableValue = new Prisma.Decimal(0)

  // Use a transaction for safety
  await dal.prisma.$transaction(async (tx) => {
    for (const row of validRows) {
      const member = memberMap.get(row.membernic)
      const product = productMap.get(row.productname)
      if (!member || !product) continue

      const loanAmount = new Prisma.Decimal(row.loanamount)
      const outstanding = new Prisma.Decimal(row.outstanding)
      const weeksRemaining = Number(row.weeksremaining)
      const totalPaid = loanAmount.minus(outstanding) // Approximation if flat rate, but we trust the outstanding provided.
      
      const loan = await tx.loan.create({
        data: {
          memberId: member.id,
          loanProductId: product.id,
          loanType: product.loanType,
          loanAmount: loanAmount,
          weeklyRental: outstanding.dividedBy(weeksRemaining), // Simplistic assumption for legacy remaining schedules
          numberOfWeeks: product.numberOfWeeks,
          totalReceivable: loanAmount, // Keeping simplistic for migration
          grantedDate: new Date(row.granteddate || new Date()),
          status: 'ACTIVE',
          verificationStatus: 'VERIFIED',
          outstanding: outstanding,
          totalPaid: totalPaid.gte(0) ? totalPaid : 0,
        }
      })

      // Generate remaining schedule rows
        const schedules = []
        let currentDate = new Date()
        const frequency = product.repaymentFrequency || 'WEEKLY'
        for (let i = 1; i <= weeksRemaining; i++) {
          if (frequency === 'DAILY') {
            currentDate = addDays(currentDate, 1)
          } else if (frequency === 'WEEKLY') {
            currentDate = addDays(currentDate, 7)
          } else if (frequency === 'BIWEEKLY') {
            currentDate = addDays(currentDate, 14)
          } else if (frequency === 'MONTHLY') {
            currentDate = addMonths(currentDate, 1)
          }
          
          schedules.push({
            loanId: loan.id,
            instalmentNumber: product.numberOfWeeks - weeksRemaining + i,
            scheduledDate: currentDate,
            scheduledAmount: loan.weeklyRental,
            isPaid: false
          })
        }

      if (schedules.length > 0) {
        await tx.repaymentSchedule.createMany({ data: schedules })
      }

      imported++
      totalReceivableValue = totalReceivableValue.add(outstanding)
    }

    // POST JOURNAL ENTRY for Migration (Opening Balances)
    // Debit 1100 (Loan Receivable)
    // Credit 3900 (Opening Balances Equity) - or equivalent
    try {
      const receivableAccount = await getAccountByCode(dal.organizationId, '1100', tx)
      let equityAccount = await getAccountByCode(dal.organizationId, '3900', tx)
      
      if (!equityAccount) {
         // Create it if it doesn't exist
         equityAccount = await tx.chartOfAccount.create({
            data: {
              organizationId: dal.organizationId,
              code: '3900',
              name: 'Opening Balances / Migration',
              type: 'EQUITY'
            }
         })
      }

      const journal = await tx.journalEntry.create({
        data: {
          organizationId: dal.organizationId,
          branchId: members[0]?.centre.branchId,
          entryDate: new Date(),
          reference: `MIGRATE-${Date.now()}`,
          description: `Legacy Loan Migration Batch`,
          sourceType: 'SYSTEM',
          sourceId: 'MIGRATION',
          lines: {
            create: [
              { accountId: receivableAccount.id, debit: totalReceivableValue, credit: 0 },
              { accountId: equityAccount.id, debit: 0, credit: totalReceivableValue }
            ]
          }
        }
      })
    } catch (err) {
      console.error("Migration journal failed", err)
      // Throw to rollback everything if accounting fails
      throw err 
    }
  })

  return { success: true, imported, totalValue: totalReceivableValue.toNumber() }
}
