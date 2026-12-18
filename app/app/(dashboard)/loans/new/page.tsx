"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import type { Member } from "@/lib/types"
import type { LoanProduct } from "@prisma/client"
import { calculateLoanTerms } from "@/lib/calc-engine"

type Product = Omit<LoanProduct, "multiplier"> & { multiplier: string }

async function getMembers() {
  const members: Member[] = []
  let page = 1
  let totalPages = 1
  do {
    const response = await fetch("/api/members?page=" + page + "&limit=100")
    if (!response.ok) throw new Error("Could not load members. Reload the page and try again.")
    const { data, meta } = await response.json()
    if (!Array.isArray(data) || !Number.isInteger(meta?.totalPages)) {
      throw new Error("The member list could not be read. Reload the page and try again.")
    }
    members.push(...data)
    totalPages = meta.totalPages
    page++
  } while (page <= totalPages)
  return members
}

export default function NewLoanPage() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [step, setStep] = useState<1 | 2>(1)
  
  const [members, setMembers] = useState<Member[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState("")

  const [formData, setFormData] = useState({
    memberId: "",
    loanProductId: "",
    loanAmount: 50000,
    
    // Guarantor
    guarantorType: "EXISTING" as "EXISTING" | "NEW",
    guarantorMemberId: "",
    guarantorName: "",
    guarantorNic: "",
    guarantorContact: "",
    guarantorRelationship: ""
  })

  useEffect(() => {
    const fetchData = async () => {
      try {
        setIsLoading(true)
        const [memberList, productsRes] = await Promise.all([
          getMembers(),
          fetch('/api/loan-products')
        ])
        
        const products = await productsRes.json()
        if (!productsRes.ok || !Array.isArray(products)) {
          throw new Error("Could not load loan products. Reload the page and try again.")
        }
        setMembers(memberList)
        setProducts(products.filter((product: Product) => product.isActive))
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load application options.")
      } finally {
        setIsLoading(false)
      }
    }
    fetchData()
  }, [])

  const selectedProduct = products.find(p => p.id === formData.loanProductId)
  const rate = selectedProduct ? (Number(selectedProduct.multiplier) - 1) * 100 : 0
  let terms: ReturnType<typeof calculateLoanTerms> | undefined
  let termsError = ""
  if (selectedProduct && formData.loanAmount > 0) {
    try {
      terms = calculateLoanTerms(formData.loanAmount, selectedProduct)
    } catch {
      termsError = "Ask an administrator to review this product's loan terms."
    }
  }

  const handleSave = async () => {
    const hasGuarantor = formData.guarantorType === "EXISTING"
      ? Boolean(formData.guarantorMemberId)
      : Boolean(formData.guarantorName.trim())
    if (!hasGuarantor && (formData.guarantorRelationship.trim() ||
      (formData.guarantorType === "NEW" && (formData.guarantorNic.trim() || formData.guarantorContact.trim())))) {
      setError(formData.guarantorType === "EXISTING" ? "Select the guarantor member." : "Enter the guarantor's name.")
      return
    }
    try {
      setError("")
      setIsSubmitting(true)
      const guarantor = formData.guarantorType === "EXISTING"
        ? { memberId: formData.guarantorMemberId, relationship: formData.guarantorRelationship.trim() }
        : { name: formData.guarantorName.trim(), nic: formData.guarantorNic.trim(), contact: formData.guarantorContact.trim(), relationship: formData.guarantorRelationship.trim() }
      const res = await fetch('/api/loans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId: formData.memberId, loanProductId: formData.loanProductId, loanAmount: formData.loanAmount, guarantors: hasGuarantor ? [guarantor] : [] })
      })
      if (res.ok) {
        void queryClient.invalidateQueries({ queryKey: ["loans"] })
        router.push("/app/loans")
      } else {
        const result = await res.json()
        setError(result.message || result.error || "Could not submit the application.")
      }
    } catch {
      setError("Could not confirm submission. Check the loans list before submitting again.")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="flex flex-col gap-10 w-full">
      
      {/* Hero Section */}
      <div className="flex flex-col gap-4">
        <h1 
          className="text-[44px] leading-[1.3] text-navy-900 font-serif font-normal"
          style={{ letterSpacing: '-0.66px' }}
        >
          New Loan Application
        </h1>
        <p className="text-[17px] text-slate-500 max-w-[600px] leading-[1.35]">
          Originate a new loan facility and record guarantor compliance details.
        </p>
      </div>

      {(error || termsError) && <p role="alert" className="text-destructive">{error || termsError}</p>}
      {!isLoading && !error && (!members.length || !products.length) && (
        <p role="status" className="text-muted-foreground">
          {!members.length ? "Register a member before applying for a loan." : "Ask an administrator to configure an active loan product."}
        </p>
      )}

      {/* Progress Indicator */}
      <div className="flex items-center gap-3">
        <div className={`h-[4px] flex-1 rounded-full transition-colors ${step >= 1 ? "bg-navy-900" : "bg-slate-50"}`} />
        <div className={`h-[4px] flex-1 rounded-full transition-colors ${step >= 2 ? "bg-navy-900" : "bg-slate-50"}`} />
      </div>

      {/* Step 1: Loan Details */}
      {step === 1 && (
        <div className="bg-white rounded-[24px] shadow-subtle-3 p-[40px] flex flex-col gap-8">
          <h2 className="text-[26px] font-sans font-medium text-navy-900 tracking-[-0.23px]">
            Facility Details
          </h2>
          
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between ml-1">
                <label className="text-[15px] text-navy-900 font-sans">Borrower (Member)</label>
                <Link href="/app/members" className="text-[13px] text-slate-500 hover:text-navy-900 hover:underline transition-colors font-medium">
                  + Register New Member
                </Link>
              </div>
              <select 
                value={formData.memberId} 
                onChange={e => setFormData({...formData, memberId: e.target.value, guarantorMemberId: ""})}
                className="bg-white border border-[#ececec] rounded-[16px] px-[16px] py-[14px] text-[16px] text-navy-900 outline-none focus:border-navy-900 appearance-none"
              >
                <option value="" disabled className="text-slate-300">{isLoading ? "Loading..." : "Select Member"}</option>
                {members.map(m => (
                  <option key={m.id} value={m.id}>{m.name} ({m.memberNumber})</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="flex flex-col gap-2">
                <label className="text-[15px] text-navy-900 font-sans ml-1">Loan Product</label>
                <select 
                  value={formData.loanProductId} 
                  onChange={e => setFormData({...formData, loanProductId: e.target.value})}
                  className="bg-white border border-[#ececec] rounded-[16px] px-[16px] py-[14px] text-[16px] text-navy-900 outline-none focus:border-navy-900 appearance-none"
                >
                  <option value="" disabled className="text-slate-300">{isLoading ? "Loading..." : "Select Product"}</option>
                  {products.map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-[15px] text-navy-900 font-sans ml-1">Principal Amount (LKR)</label>
                <input 
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={formData.loanAmount}
                  onChange={e => setFormData({...formData, loanAmount: Number(e.target.value) || 0})}
                  className="bg-white border border-[#ececec] rounded-[16px] px-[16px] py-[14px] text-[16px] text-navy-900 outline-none focus:border-navy-900"
                />
              </div>
            </div>

            {/* Terms Summary (Neutral Block) */}
            <div className="bg-slate-50 rounded-[16px] p-[24px] grid grid-cols-2 md:grid-cols-4 gap-6 mt-4">
              <div className="flex flex-col gap-1">
                <span className="text-[13px] text-slate-400 font-sans uppercase tracking-wider">Term</span>
                <span className="text-[18px] text-navy-900 font-sans font-medium">{selectedProduct?.numberOfWeeks || 0} Weeks</span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-[13px] text-slate-400 font-sans uppercase tracking-wider">Term Rate</span>
                <span className="text-[18px] text-navy-900 font-sans font-medium">{rate.toFixed(2)}%</span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-[13px] text-slate-400 font-sans uppercase tracking-wider">Total</span>
                <span className="text-[18px] text-navy-900 font-sans font-medium">LKR {terms?.totalReceivable.toNumber().toLocaleString() ?? "\u2014"}</span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-[13px] text-slate-400 font-sans uppercase tracking-wider">Instalment</span>
                <span className="text-[18px] text-navy-900 font-sans font-medium">LKR {terms?.installmentAmount.toFixed(2) ?? "\u2014"}</span>
              </div>
            </div>

            <div className="flex justify-end pt-4">
              <button 
                onClick={() => setStep(2)} 
                disabled={!formData.memberId || !terms}
                className="flex items-center justify-center bg-navy-900 text-white rounded-full px-[24px] py-[14px] text-[16px] font-sans transition-opacity hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Continue to Guarantor
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Step 2: Guarantor */}
      {step === 2 && (
        <div className="bg-white rounded-[24px] shadow-subtle-3 p-[40px] flex flex-col gap-8">
          <h2 className="text-[26px] font-sans font-medium text-navy-900 tracking-[-0.23px]">
            Guarantor Details
          </h2>
          
          <div className="flex flex-col gap-8">
            
            {/* Custom Tab Pills */}
            <div className="flex items-center gap-2 bg-slate-50 p-[4px] rounded-full w-fit">
              <button 
                onClick={() => setFormData({...formData, guarantorType: "EXISTING"})}
                className={`px-[24px] py-[10px] rounded-full text-[15px] font-sans transition-colors ${formData.guarantorType === "EXISTING" ? "bg-white text-navy-900 font-medium shadow-subtle-2" : "text-slate-500 hover:text-navy-900"}`}
              >
                Existing Member
              </button>
              <button 
                onClick={() => setFormData({...formData, guarantorType: "NEW"})}
                className={`px-[24px] py-[10px] rounded-full text-[15px] font-sans transition-colors ${formData.guarantorType === "NEW" ? "bg-white text-navy-900 font-medium shadow-subtle-2" : "text-slate-500 hover:text-navy-900"}`}
              >
                External Guarantor
              </button>
            </div>

            {formData.guarantorType === "EXISTING" && (
              <div className="flex flex-col gap-6">
                <div className="flex flex-col gap-2">
                  <label className="text-[15px] text-navy-900 font-sans ml-1">Select Member</label>
                  <select 
                    value={formData.guarantorMemberId} 
                    onChange={e => setFormData({...formData, guarantorMemberId: e.target.value})}
                    className="bg-white border border-[#ececec] rounded-[16px] px-[16px] py-[14px] text-[16px] text-navy-900 outline-none focus:border-navy-900 appearance-none"
                  >
                    <option value="" disabled className="text-slate-300">Search member...</option>
                    {members.filter(m => m.id !== formData.memberId).map(m => (
                      <option key={m.id} value={m.id}>{m.name} ({m.nic})</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-2">
                  <label className="text-[15px] text-navy-900 font-sans ml-1">Relationship to Borrower</label>
                  <input 
                    value={formData.guarantorRelationship} 
                    onChange={e => setFormData({...formData, guarantorRelationship: e.target.value})}
                    placeholder="e.g. Spouse, Friend, Parent"
                    className="bg-white border border-[#ececec] rounded-[16px] px-[16px] py-[14px] text-[16px] text-navy-900 placeholder:text-slate-300 outline-none focus:border-navy-900"
                  />
                </div>
              </div>
            )}

            {formData.guarantorType === "NEW" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="flex flex-col gap-2">
                  <label className="text-[15px] text-navy-900 font-sans ml-1">Full Name</label>
                  <input 
                    value={formData.guarantorName} 
                    onChange={e => setFormData({...formData, guarantorName: e.target.value})}
                    className="bg-white border border-[#ececec] rounded-[16px] px-[16px] py-[14px] text-[16px] text-navy-900 outline-none focus:border-navy-900"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <label className="text-[15px] text-navy-900 font-sans ml-1">NIC</label>
                  <input 
                    value={formData.guarantorNic} 
                    onChange={e => setFormData({...formData, guarantorNic: e.target.value})}
                    className="bg-white border border-[#ececec] rounded-[16px] px-[16px] py-[14px] text-[16px] text-navy-900 outline-none focus:border-navy-900"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <label className="text-[15px] text-navy-900 font-sans ml-1">Contact Number</label>
                  <input 
                    value={formData.guarantorContact} 
                    onChange={e => setFormData({...formData, guarantorContact: e.target.value})}
                    className="bg-white border border-[#ececec] rounded-[16px] px-[16px] py-[14px] text-[16px] text-navy-900 outline-none focus:border-navy-900"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <label className="text-[15px] text-navy-900 font-sans ml-1">Relationship</label>
                  <input 
                    value={formData.guarantorRelationship} 
                    onChange={e => setFormData({...formData, guarantorRelationship: e.target.value})}
                    className="bg-white border border-[#ececec] rounded-[16px] px-[16px] py-[14px] text-[16px] text-navy-900 outline-none focus:border-navy-900"
                  />
                </div>
              </div>
            )}

            <div className="flex justify-between pt-6 border-t border-border/40 mt-2">
              <button 
                onClick={() => setStep(1)}
                className="flex items-center justify-center border border-navy-900 text-navy-900 rounded-full px-[24px] py-[14px] text-[16px] font-sans transition-opacity hover:opacity-70"
              >
                Back
              </button>
              <button 
                onClick={handleSave}
                disabled={isSubmitting}
                className="flex items-center justify-center bg-navy-900 text-white rounded-full px-[24px] py-[14px] text-[16px] font-sans transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {isSubmitting ? "Submitting..." : "Submit Application"}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  )
}
