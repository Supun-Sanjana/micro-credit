"use client"

import { notify } from "@/components/operation-notification"
import { useState } from "react"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { getCashFlows, upsertCashFlow } from "@/app/actions/cashflow"

export default function CashFlowPage() {
  const queryClient = useQueryClient()
  const [date, setDate] = useState(() => new Date().toISOString().split("T")[0])
  const [isModalOpen, setModalOpen] = useState(false)
  const [formData, setFormData] = useState({
    branchId: "",
    centreName: "",
    loanType: "QUICK",
    loansIssued: 0,
    amountIssued: 0,
    dcAmount: 0,
    recoveryAmount: 0,
    totalRecovery: 0,
    note: "",
  })

  // 1. Fetch & cache branches (shared with Branches page)
  const { data: branches = [] } = useQuery<any[]>({
    queryKey: ["branches"],
    queryFn: async () => {
      const res = await fetch("/api/branches")
      if (!res.ok) return []
      return res.json()
    },
  })

  // 2. Fetch & cache centres (shared with Centres, Groups, Members, Collection pages)
  const { data: centresData } = useQuery<any>({
    queryKey: ["centres"],
    queryFn: async () => {
      const res = await fetch("/api/centres")
      if (!res.ok) return []
      const data = await res.json()
      return Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : []
    },
  })
  const centres: any[] = Array.isArray(centresData) ? centresData : Array.isArray(centresData?.data) ? centresData.data : []

  // 3. Fetch & cache daily cash flows for the selected date
  const { data: flows = [], isLoading: loading } = useQuery<any[]>({
    queryKey: ["cashflows", date],
    queryFn: () => getCashFlows(date),
  })

  // 4. Mutation for adding/upserting a cash flow record
  const saveMutation = useMutation({
    mutationFn: async (payload: any) => {
      await upsertCashFlow(payload)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cashflows"] })
      setModalOpen(false)
      setFormData({
        branchId: "",
        centreName: "",
        loanType: "QUICK",
        loansIssued: 0,
        amountIssued: 0,
        dcAmount: 0,
        recoveryAmount: 0,
        totalRecovery: 0,
        note: "",
      })
    },
    onError: (err) => {
      console.error("An error occurred during fetch")
      notify("Could not confirm the cash flow record. Check the list before trying again.")
    },
  })

  const handleDateChange = (newDate: string) => {
    setDate(newDate)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    saveMutation.mutate({
      ...formData,
      date,
    })
  }

  return (
    <div className="flex flex-col gap-8 w-full">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-serif font-medium tracking-tight text-navy-900 mb-1">
            Daily Cash Flow
          </h1>
          <p className="text-[15px] text-slate-500">
            Track daily disbursements and collections by branch and centre.
          </p>
        </div>
        
        <div className="flex items-center gap-3">
          <input 
            type="date" 
            value={date}
            onChange={(e) => handleDateChange(e.target.value)}
            className="bg-white border border-[#ececec] rounded-full px-4 py-2 text-[14px] text-navy-900 outline-none focus:border-navy-900 shadow-subtle"
          />
          <button 
            onClick={() => {
              setFormData({ ...formData, branchId: branches[0]?.id || "" })
              setModalOpen(true)
            }}
            className="bg-navy-900 text-white rounded-full px-5 py-2 text-[14px] font-medium hover:opacity-90 shadow-subtle"
          >
            Add Record
          </button>
        </div>
      </div>

      <div className="bg-white rounded-[24px] p-6 shadow-subtle border border-[#ececec]">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border/40">
                <th className="pb-4 font-sans text-[13px] text-slate-500 font-medium uppercase tracking-wider">Branch</th>
                <th className="pb-4 font-sans text-[13px] text-slate-500 font-medium uppercase tracking-wider">Centre</th>
                <th className="pb-4 font-sans text-[13px] text-slate-500 font-medium uppercase tracking-wider">Type</th>
                <th className="pb-4 font-sans text-[13px] text-slate-500 font-medium uppercase tracking-wider">Issued</th>
                <th className="pb-4 font-sans text-[13px] text-slate-500 font-medium uppercase tracking-wider">Recovered</th>
                <th className="pb-4 font-sans text-[13px] text-slate-500 font-medium uppercase tracking-wider">Note</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="text-center py-12 text-slate-500 text-[14px]">Loading...</td>
                </tr>
              ) : flows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-12 text-slate-500 text-[14px]">No cash flow records for this date.</td>
                </tr>
              ) : (
                flows.map(f => (
                  <tr key={f.id} className="border-b border-border/40 last:border-0 hover:bg-slate-50/30 transition-colors cursor-pointer" onClick={() => {
                    setFormData({
                      branchId: f.branchId,
                      centreName: f.centreName,
                      loanType: f.loanType,
                      loansIssued: f.loansIssued,
                      amountIssued: Number(f.amountIssued),
                      dcAmount: Number(f.dcAmount),
                      recoveryAmount: Number(f.recoveryAmount),
                      totalRecovery: Number(f.totalRecovery),
                      note: f.note || ""
                    })
                    setModalOpen(true)
                  }}>
                    <td className="py-4 pr-4 text-[15px] text-navy-900">{f.branch.name}</td>
                    <td className="py-4 pr-4 text-[15px] font-medium text-navy-900">{f.centreName}</td>
                    <td className="py-4 pr-4 text-[14px] text-slate-500">{f.loanType}</td>
                    <td className="py-4 pr-4">
                      <span className="text-[15px] text-navy-900">LKR {Number(f.amountIssued).toLocaleString()}</span>
                      <span className="text-[13px] text-slate-500 block">({f.loansIssued} loans)</span>
                    </td>
                    <td className="py-4 pr-4 text-[15px] text-[#137333] font-medium">LKR {Number(f.totalRecovery).toLocaleString()}</td>
                    <td className="py-4 pr-4 text-[14px] text-slate-500 max-w-[200px] truncate">{f.note}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 bg-navy-900/20 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-[24px] p-8 max-w-md w-full shadow-subtle-3 max-h-[90vh] overflow-y-auto">
            <h2 className="text-[20px] font-medium text-navy-900 mb-6">Cash Flow Record</h2>
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              
              <div className="grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-2">
                  <label className="text-[14px] text-slate-500">Branch</label>
                  <select required value={formData.branchId} onChange={e => setFormData({...formData, branchId: e.target.value})} className="bg-slate-50 rounded-xl px-4 py-3 text-[15px] outline-none">
                    <option value="">Select Branch</option>
                    {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </div>
                <div className="flex flex-col gap-2">
                  <label className="text-[14px] text-slate-500">Loan Type</label>
                  <select required value={formData.loanType} onChange={e => setFormData({...formData, loanType: e.target.value})} className="bg-slate-50 rounded-xl px-4 py-3 text-[15px] outline-none">
                    <option value="QUICK">Quick</option>
                    <option value="BUSINESS">Business</option>
                    <option value="MICRO">Micro</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-[14px] text-slate-500">Centre</label>
                <select required value={formData.centreName} onChange={e => setFormData({...formData, centreName: e.target.value})} className="bg-slate-50 rounded-xl px-4 py-3 text-[15px] outline-none">
                  <option value="">Select Centre</option>
                  {centres.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4 pt-2">
                <div className="flex flex-col gap-2">
                  <label className="text-[14px] text-slate-500">Loans Issued</label>
                  <input type="number" required value={formData.loansIssued} onChange={e => setFormData({...formData, loansIssued: Number(e.target.value)})} className="bg-slate-50 rounded-xl px-4 py-3 text-[15px] outline-none" />
                </div>
                <div className="flex flex-col gap-2">
                  <label className="text-[14px] text-slate-500">Amount Issued</label>
                  <input type="number" step="0.01" required value={formData.amountIssued} onChange={e => setFormData({...formData, amountIssued: Number(e.target.value)})} className="bg-slate-50 rounded-xl px-4 py-3 text-[15px] outline-none" />
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-[14px] text-slate-500">Total Recovery (Cash In)</label>
                <input type="number" step="0.01" required value={formData.totalRecovery} onChange={e => setFormData({...formData, totalRecovery: Number(e.target.value)})} className="bg-slate-50 rounded-xl px-4 py-3 text-[15px] outline-none" />
              </div>

              <div className="flex flex-col gap-2 pt-2">
                <label className="text-[14px] text-slate-500">Note</label>
                <textarea value={formData.note} onChange={e => setFormData({...formData, note: e.target.value})} className="bg-slate-50 rounded-xl px-4 py-3 text-[15px] outline-none min-h-[80px]" placeholder="Optional notes..."></textarea>
              </div>

              <div className="flex gap-3 mt-4">
                <button type="button" onClick={() => setModalOpen(false)} className="flex-1 py-3 border border-[#ececec] rounded-full font-medium hover:bg-slate-50 transition-colors">Cancel</button>
                <button type="submit" className="flex-1 py-3 bg-navy-900 text-white rounded-full font-medium hover:opacity-90 transition-opacity">Save Record</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
