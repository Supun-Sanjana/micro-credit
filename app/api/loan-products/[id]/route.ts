import { canManageOrganization } from "@/lib/organization-roles"
import { Prisma } from "@prisma/client"
import { NextResponse } from "next/server"
import { getScopedDal } from "@/lib/dal"
import { logAudit } from "@/lib/audit"

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const dal = await getScopedDal()
    const { id } = await params
    
    const product = await dal.prisma.loanProduct.findUnique({
      where: { id }
    })
    
    if (!product) return NextResponse.json({ error: "Not found" }, { status: 404 })
      
    return NextResponse.json(product)
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 401 })
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const dal = await getScopedDal()
    if (!canManageOrganization(dal.role)) {
      return NextResponse.json({ error: "Only administrators can manage loan products." }, { status: 403 })
    }
    const { id } = await params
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
    
    const existingProduct = await dal.prisma.loanProduct.findUnique({ where: { id } })
    const product = await dal.prisma.loanProduct.update({
      where: { id },
      data: {
        name: json.name?.trim(),
        loanType: json.loanType,
        numberOfWeeks: json.numberOfWeeks,
        multiplier: json.multiplier,
        calculationMethod: json.calculationMethod,
        interestMethod: json.interestMethod,
        repaymentFrequency: json.repaymentFrequency,
        isActive: json.isActive,
      }
    })
    
    await logAudit({
      dal,
      action: "UPDATE",
      entityType: "LoanProduct",
      entityId: id,
      before: existingProduct,
      after: product
    })

    return NextResponse.json(product)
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

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const dal = await getScopedDal()
    if (!canManageOrganization(dal.role)) {
      return NextResponse.json({ error: "Only administrators can manage loan products." }, { status: 403 })
    }
    const { id } = await params
    
    const product = await dal.prisma.loanProduct.findUnique({ where: { id } })
    await dal.prisma.loanProduct.delete({
      where: { id }
    })
    
    if (product) {
      await logAudit({
        dal,
        action: "DELETE",
        entityType: "LoanProduct",
        entityId: id,
        before: product
      })
    }
    
    return NextResponse.json({ success: true })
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
