import { PrismaClient } from '@prisma/client'
import { defaultChart } from '../lib/default-chart-of-accounts'

const prisma = new PrismaClient()

// Standard Chart of Accounts for Microfinance (CGAP inspired)
async function seedChartOfAccounts(organizationId: string) {
  console.log(`Seeding Chart of Accounts for organization: ${organizationId}`)
  let createdCount = 0

  for (const account of defaultChart) {
    const existing = await prisma.chartOfAccount.findUnique({
      where: {
        organizationId_code: {
          organizationId,
          code: account.code,
        },
      },
    })

    if (!existing) {
      await prisma.chartOfAccount.create({
        data: {
          organizationId,
          code: account.code,
          name: account.name,
          type: account.type,
          isActive: true,
        },
      })
      createdCount++
    }
  }

  console.log(`Created ${createdCount} new accounts out of ${defaultChart.length} templates.`)
}

async function main() {
  const orgs = await prisma.organization.findMany()
  if (orgs.length === 0) {
    console.log("No organizations found. Run main seed script first.")
    return
  }

  for (const org of orgs) {
    await seedChartOfAccounts(org.id)
  }
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
