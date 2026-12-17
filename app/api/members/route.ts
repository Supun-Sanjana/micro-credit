import prisma from "@/lib/prisma"
import { formatMemberNumber, nextMemberSequences } from "@/lib/member-number"
import { NextResponse } from "next/server"
import { getScopedDal } from "@/lib/dal"
import { checkDuplicateNIC, checkDuplicatePhone } from "@/lib/intelligence/anomaly-detector"

export async function GET(request: Request) {
  try {
    const dal = await getScopedDal()
    const { searchParams } = new URL(request.url)
    const centreId = searchParams.get("centreId")
    const groupId = searchParams.get("groupId")
    
    const where: any = {
      centre: { branch: { organizationId: dal.organizationId } }
    }
    if (centreId) where.centreId = centreId
    if (groupId) {
      where.groupMemberships = { some: { groupId, status: "ACTIVE", group: { organizationId: dal.organizationId } } }
    }

    const page = parseInt(searchParams.get("page") || "1")
    const limit = parseInt(searchParams.get("limit") || "10")
    const skip = (page - 1) * limit

    const [members, total] = await Promise.all([
      dal.prisma.member.findMany({
        where,
        include: {
          centre: { include: { branch: true } },
          groupMemberships: {
          where: { status: "ACTIVE", group: { organizationId: dal.organizationId } },
          select: { group: { select: { id: true, name: true, groupNumber: true } } },
        },
        },
        orderBy: { memberNumber: 'asc' },
        skip,
        take: limit
      }),
      dal.prisma.member.count({ where })
    ])
    
    return NextResponse.json({
      data: members,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) }
    })
    
    
  } catch (error: any) {
    if (error?.message === "ORG_SUSPENDED") {
      return NextResponse.json({ error: "ORG_SUSPENDED", message: "Free trial or subscription has expired. Please upgrade in Settings." }, { status: 403 })
    }
    return NextResponse.json({ error: error.message }, { status: 401 })
  }
}

export async function POST(request: Request) {
  try {
    const dal = await getScopedDal()
    const json = await request.json()
    
    // Verify centre belongs to org
    const centre = await dal.prisma.centre.findUnique({
      where: { id: json.centreId },
      include: { branch: true }
    })
    
    if (!centre || centre.branch.organizationId !== dal.organizationId) {
      return NextResponse.json({ error: "Invalid centre" }, { status: 400 })
    }

    const organizationId = dal.organizationId
    const nic = typeof json.nic === "string" ? json.nic.trim() : null
    const member = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id = ${organizationId} FOR UPDATE`
      if (nic) {
        const existing = await tx.member.findFirst({ where: { organizationId, nic: { equals: nic, mode: "insensitive" } } })
        if (existing) return null
      }
      const existingNumbers = await tx.member.findMany({
        where: { organizationId, memberNumber: { startsWith: centre.centreCode + "/" } },
        select: { memberNumber: true },
      })
      const sequence = nextMemberSequences(existingNumbers).get(centre.centreCode) ?? 1
      return tx.member.create({
        data: {
          memberNumber: formatMemberNumber(centre.centreCode, sequence),
          name: json.name,
          nic: nic || null,
          address: json.address,
          contact1: json.contact1,
          contact2: json.contact2,
          groupNumber: json.groupNumber,
          centreId: centre.id,
          organizationId,
        },
      })
    })
    if (!member) return NextResponse.json({ error: "NIC already exists" }, { status: 400 })

    // Risk anomaly detection
    checkDuplicateNIC(member.nic, dal.organizationId, member.id)
    checkDuplicatePhone(member.contact1, dal.organizationId, member.id)
    if (member.contact2) {
      checkDuplicatePhone(member.contact2, dal.organizationId, member.id)
    }
    
    return NextResponse.json(member, { status: 201 })
  } catch (error: any) {
    if (error?.message === "ORG_SUSPENDED") {
      return NextResponse.json({ error: "ORG_SUSPENDED", message: "Free trial or subscription has expired. Please upgrade in Settings." }, { status: 403 })
    }
    return NextResponse.json({ error: error.message }, { status: 400 })
  }
}
