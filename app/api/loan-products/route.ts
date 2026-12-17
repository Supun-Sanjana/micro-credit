import { canManageOrganization } from "@/lib/organization-roles"
import { Prisma } from "@prisma/client"
import { NextResponse } from "next/server"
import { getScopedDal } from "@/lib/dal"

export async function GET() {
  try {
    const dal = await getScopedDal()
    
    const products = await dal.prisma.loanProduct.findMany({
      where: { organizationId: dal.organizationId },
      orderBy: { createdAt: 'desc' }
    })
    
    return NextResponse.json(products)
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 401 })
  }
}

export async function POST(request: Request) {
  try {
    const dal = await getScopedDal()
    if (!canManageOrganization(dal.role)) {
      return NextResponse.json({ error: "Only admins can create loan products" }, { status: 403 })
    }
    const json = await request.json()
    if (json.name !== undefined && (typeof json.name !== "string" || !json.name.trim())) {
      return NextResponse.json({ error: "Enter a product name." }, { status: 400 })
    }
    if (json.numberOfWeeks !== undefined && (!Number.isInteger(json.numberOfWeeks) || json.numberOfWeeks < 1)) {
      return NextResponse.json({ error: "Enter a positive whole number of instalments." }, { status: 400 })
    }
    if (json.multiplier !== undefined &&
        ((typeof json.multiplier !== "string" && typeof json.multiplier !== "number") ||
         !Number.isFinite(Number(json.multiplier)) || Number(json.multiplier) < 1 || Number(json.multiplier) >= 1_000_000)) {
      return NextResponse.json({ error: "Enter a valid nonnegative term rate." }, { status: 400 })
    }
    
    const product = await dal.prisma.loanProduct.create({
      data: {
        name: json.name?.trim(),
        loanType: json.loanType,
        numberOfWeeks: json.numberOfWeeks,
        multiplier: json.multiplier,
        calculationMethod: json.calculationMethod,
        interestMethod: json.interestMethod,
        repaymentFrequency: json.repaymentFrequency,
        isActive: json.isActive ?? true,
        organizationId: dal.organizationId
      }
    })
    
    return NextResponse.json(product, { status: 201 })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") {
        return NextResponse.json({ error: "A loan product already uses this name." }, { status: 409 })
      }
      if (error.code === "P2025") {
        return NextResponse.json({ error: "This loan product could not be found." }, { status: 404 })
      }
      if (error.code === "P2003") {
        return NextResponse.json({ error: "This product is linked to loans. Deactivate it to prevent new applications." }, { status: 409 })
      }
    }
    console.error("[Loan products] Save failed", error)
    return NextResponse.json({ error: "Could not save the change. Check the product details and your access, then try again." }, { status: 400 })
  }
}
