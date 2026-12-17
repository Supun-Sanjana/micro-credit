import { NextResponse } from "next/server"
import { getCurrentOrganizationUser } from "@/lib/current-organization-user"
import { canManageOrganization } from "@/lib/organization-roles"
import prisma from "@/lib/prisma"
export async function POST(req: Request) {
  try {
    const user = await getCurrentOrganizationUser()
    const organizationId = user?.organizationId

    if (!user || !organizationId) {
      return NextResponse.json(
        { error: "Unauthorized. Please sign in to submit a payment claim." },
        { status: 401 }
      )
    }

    if (!user.isActive || !canManageOrganization(user.role)) {
      return NextResponse.json({ error: "Ask an administrator to submit a payment claim." }, { status: 403 })
    }

    const formData = await req.formData()
    const amount = formData.get("amount") as string
    const bankReference = formData.get("bankReference") as string
    const paidDate = formData.get("paidDate") as string
    const file = formData.get("proofFile") as File | null
    const planId = formData.get("planId") as string | null

    let finalProofUrl = null
    if (file && file.size > 0) {
      // Validate file size (max 1MB)
      const MAX_FILE_SIZE = 1 * 1024 * 1024
      if (file.size > MAX_FILE_SIZE) {
        return NextResponse.json(
          { error: "File size must not exceed 1MB." },
          { status: 400 }
        )
      }

      // Validate file type
      const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
      if (!ALLOWED_MIME_TYPES.includes(file.type)) {
        return NextResponse.json(
          { error: "Only JPEG, PNG, WebP images and PDF files are allowed." },
          { status: 400 }
        )
      }

      const { S3Client, PutObjectCommand } = await import("@aws-sdk/client-s3")
      const bytes = await file.arrayBuffer()
      const buffer = Buffer.from(bytes)

      const s3 = new S3Client({
        region: process.env.AWS_REGION || "us-east-1",
        endpoint: process.env.AWS_ENDPOINT_URL_S3,
        forcePathStyle: true,
      })

      const fileName = `${organizationId}-${Date.now()}-${file.name.replace(/[^a-zA-Z0-9.-]/g, "_")}`
      
      try {
        await s3.send(
          new PutObjectCommand({
            Bucket: "claims",
            Key: fileName,
            Body: buffer,
            ContentType: file.type || "application/octet-stream",
          })
        )
      } catch (error: any) {
        console.error("Neon S3 upload error:", error)
        throw new Error("Failed to upload document to storage")
      }

      // Neon uses path-style for public URLs if an endpoint is provided
      const endpoint = process.env.AWS_ENDPOINT_URL_S3?.replace(/\/$/, "") || ""
      finalProofUrl = `${endpoint}/claims/${fileName}`
    }

    if (!amount || !bankReference || !paidDate) {
      return NextResponse.json(
        { error: "Payment amount, bank reference, and paid date are required." },
        { status: 400 }
      )
    }

    const parsedAmount = parseFloat(amount)
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      return NextResponse.json(
        { error: "Please enter a valid positive payment amount." },
        { status: 400 }
      )
    }

    const parsedDate = new Date(paidDate)
    if (isNaN(parsedDate.getTime())) {
      return NextResponse.json(
        { error: "Please enter a valid paid date." },
        { status: 400 }
      )
    }

    // Find the tenant's subscription
    let subscription = await prisma.subscription.findUnique({
      where: { organizationId },
    })

    if (!subscription) {
      // Fallback: auto-assign default plan if tenant subscription hasn't been created yet
      const defaultPlan = await prisma.subscriptionPlan.findFirst({
        where: { isActive: true },
        orderBy: { createdAt: "asc" },
      })

      if (!defaultPlan) {
        return NextResponse.json(
          { error: "No active subscription plan found in the system." },
          { status: 404 }
        )
      }

      subscription = await prisma.subscription.upsert({
        where: { organizationId },
        update: {},
        create: {
          organizationId,
          planId: defaultPlan.id,
          status: "TRIAL",
          trialEndsAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        },
      })
    }

    // Check if there is already a claim currently in PENDING status
    const existingPending = await prisma.paymentClaim.findFirst({
      where: {
        subscriptionId: subscription.id,
        status: "PENDING",
      },
    })

    if (existingPending) {
      return NextResponse.json(
        { error: "A payment claim is already currently under review." },
        { status: 409 }
      )
    }

    // If an upgrade or specific plan was chosen, update the subscription's target plan
    if (planId) {
      const targetPlan = await prisma.subscriptionPlan.findUnique({
        where: { id: planId },
      })
      if (targetPlan && targetPlan.isActive && targetPlan.id !== subscription.planId) {
        await prisma.subscription.update({
          where: { id: subscription.id },
          data: { planId: targetPlan.id },
        })
      }
    }

    // Create PaymentClaim
    const claim = await prisma.paymentClaim.create({
      data: {
        subscriptionId: subscription.id,
        amount: parsedAmount,
        bankReference: bankReference.trim(),
        paidDate: parsedDate,
        proofUrl: finalProofUrl,
        status: "PENDING",
      },
    })

    return NextResponse.json(
      {
        success: true,
        message: "Payment claim submitted successfully and is pending review.",
        claim,
      },
      { status: 201 }
    )
  } catch (error) {
    console.error("Payment claim submission error:", error)
    return NextResponse.json(
      { error: "An unexpected error occurred while processing your claim." },
      { status: 500 }
    )
  }
}
