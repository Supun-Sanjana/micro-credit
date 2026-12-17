"use client"

import { useState, useEffect } from "react"
import type { LoanProduct } from "@prisma/client"
import { Search, Plus, X, Box, Edit, Trash2 } from "lucide-react"

type Product = Omit<LoanProduct, "multiplier"> & { multiplier: string }

const emptyProduct = { name: "", loanType: "QUICK", numberOfWeeks: 13, interestType: "FLAT", rate: 0, isActive: true }

function termRate(multiplier: string) {
  return Number(((Number(multiplier) - 1) * 100).toFixed(2))
}

function AddProductDrawer({ open, onClose, onSuccess, editProduct }: {
  open: boolean
  onClose: () => void
  onSuccess: (product: Product) => void
  editProduct: Product | null
}) {
  const [form, setForm] = useState(emptyProduct)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState("")
  
  useEffect(() => {
    if (open) {
      if (editProduct) {
        setForm({
          name: editProduct.name,
          loanType: editProduct.loanType,
          numberOfWeeks: editProduct.numberOfWeeks,
          interestType: editProduct.interestMethod === "DECLINING_BALANCE" || editProduct.calculationMethod !== "FLAT" ? "DECLINING_BALANCE" : "FLAT",
          rate: termRate(editProduct.multiplier),
          isActive: editProduct.isActive,
        })
      } else {
        setForm(emptyProduct)
      }
      setError("")
    }
  }, [open, editProduct])

  const handleSubmit = async (e: any) => {
    e.preventDefault()
    try {
      setSubmitting(true); setError("")
      const { name, loanType, numberOfWeeks, interestType, rate, isActive } = form
      const calculationMethod = interestType === "DECLINING_BALANCE" && editProduct?.calculationMethod === "FIXED_INSTALLMENT"
        ? "FIXED_INSTALLMENT"
        : interestType
      const payload = { name, loanType, numberOfWeeks, multiplier: (1 + rate / 100).toFixed(4), calculationMethod, interestMethod: interestType, isActive }
      const res = await fetch(editProduct ? `/api/loan-products/${editProduct.id}` : '/api/loan-products', {
        method: editProduct ? 'PUT' : 'POST',
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      if (!res.ok) { const d = await res.json(); throw new Error(d.error || "Failed to save product") }
      onSuccess(await res.json())
      setForm(emptyProduct)
      onClose()
    } catch (err: any) { setError(err.message) }
    finally { setSubmitting(false) }
  }

  const inputCls = "w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2.5 text-[14px] text-navy-900 placeholder:text-slate-400 outline-none focus:border-brand-500 focus:bg-white focus:ring-2 focus:ring-brand-500/10 transition-all"

  return (
    <>
      <div className={`fixed inset-0 z-40 bg-black/30 backdrop-blur-[2px] transition-opacity duration-300 ${open ? "opacity-100" : "opacity-0 pointer-events-none"}`} onClick={onClose} />
      <aside className={`fixed top-0 right-0 z-50 h-full w-full sm:w-[420px] bg-white shadow-2xl flex flex-col transition-transform duration-300 ease-in-out ${open ? "translate-x-0" : "translate-x-full"}`}>
        <div className="flex items-center justify-between px-6 py-5 border-b border-gray-100">
          <div><h2 className="text-[17px] font-semibold text-navy-900">{editProduct ? 'Edit Product' : 'Create Product'}</h2><p className="text-[13px] text-slate-500 mt-0.5">Configure lending terms</p></div>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 text-slate-400 hover:text-slate-600"><X className="w-4 h-4" /></button>
        </div>
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-6 flex flex-col gap-5">
          {error && <div className="text-[13px] text-danger-600 bg-danger-50 rounded-lg px-4 py-3 border border-danger-100">{error}</div>}
          
          <div className="flex flex-col gap-1.5">
            <label className="text-[13px] font-medium text-slate-700">Product Name <span className="text-danger-500">*</span></label>
            <input required placeholder="E.g. Quick 13W" value={form.name} onChange={e => setForm({...form, name: e.target.value})} className={inputCls} />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-[13px] font-medium text-slate-700">Category</label>
              <select value={form.loanType} onChange={e => setForm({...form, loanType: e.target.value})} className={inputCls}>
                <option value="QUICK">QUICK</option><option value="BUSINESS">BUSINESS</option><option value="MICRO">MICRO</option>
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-[13px] font-medium text-slate-700">Weeks <span className="text-danger-500">*</span></label>
              <input required type="number" min="1" value={form.numberOfWeeks} onChange={e => setForm({...form, numberOfWeeks: parseInt(e.target.value)||0})} className={inputCls} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 border-t border-gray-100 pt-5">
            <div className="flex flex-col gap-1.5">
              <label className="text-[13px] font-medium text-slate-700">Interest Type</label>
              <select value={form.interestType} onChange={e => setForm({...form, interestType: e.target.value})} className={inputCls}>
                <option value="FLAT">FLAT</option><option value="DECLINING_BALANCE">Reducing balance</option>
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-[13px] font-medium text-slate-700">Term rate (%) <span className="text-danger-500">*</span></label>
              <input required type="number" min="0" step="0.01" value={form.rate} onChange={e => setForm({...form, rate: parseFloat(e.target.value)||0})} className={inputCls} />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-foreground">
            <input type="checkbox" checked={form.isActive} onChange={e => setForm({ ...form, isActive: e.target.checked })} />
            Available for new applications
          </label>

          <div className="mt-auto pt-4 border-t border-gray-100 flex gap-3">
            <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-lg border border-gray-200 text-[14px] font-medium text-slate-600 hover:bg-gray-50 transition-colors">Cancel</button>
            <button type="submit" disabled={submitting} className="flex-1 py-2.5 rounded-lg bg-brand-600 text-white text-[14px] font-medium hover:bg-brand-700 transition-colors disabled:opacity-60">{submitting ? "Saving..." : (editProduct ? "Update" : "Create")}</button>
          </div>
        </form>
      </aside>
    </>
  )
}

export default function LoanProductsPage() {
  const [products, setProducts] = useState<Product[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [search, setSearch] = useState("")
  const [error, setError] = useState("")

  const fetchProducts = async () => {
    try {
      setIsLoading(true)
      const res = await fetch('/api/loan-products')
      if (!res.ok) throw new Error()
      setProducts(await res.json())
    } catch {
      setError("Could not load loan products. Reload the page and try again.")
    } finally { setIsLoading(false) }
  }
  useEffect(() => { fetchProducts() }, [])

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure?")) return
    try {
      const res = await fetch(`/api/loan-products/${id}`, { method: 'DELETE' })
      if (!res.ok) {
        const result = await res.json()
        setError(result.error || "Could not delete the product.")
        return
      }
      setError("")
      setProducts(current => current.filter(product => product.id !== id))
    } catch {
      setError("Could not delete the product. Check whether it is linked to existing loans.")
    }
  }

  const filtered = products.filter(p => {
    const q = search.toLowerCase()
    return !q || p.name.toLowerCase().includes(q) || p.loanType.toLowerCase().includes(q)
  })

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-[26px] font-bold text-navy-900 tracking-tight">Loan Products</h1>
          <p className="text-[14px] text-slate-500 mt-0.5">{isLoading ? "Loading..." : `${products.length} products configured`}</p>
        </div>
        <button disabled={isLoading} onClick={() => { setEditingProduct(null); setDrawerOpen(true); }} className="flex items-center gap-2 bg-brand-600 hover:bg-brand-700 text-white text-[14px] font-medium px-4 py-2.5 rounded-lg shadow-sm transition-colors">
          <Plus className="w-4 h-4" /> Create Product
        </button>
      </div>

      {error && <p role="alert" className="mb-4 text-destructive">{error}</p>}
      <div className="flex flex-col sm:flex-row gap-3 mb-5">
        <div className="relative flex-1 max-w-[480px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input placeholder="Search products..." value={search} onChange={e => setSearch(e.target.value)} className="w-full pl-9 pr-4 py-2.5 text-[14px] bg-white border border-gray-200 rounded-lg text-navy-900 placeholder:text-slate-400 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/10 transition-all" />
        </div>
      </div>

      <div className="flex-1 bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50/80">
                <th className="text-left py-3 px-5 text-[12px] font-semibold text-slate-500 uppercase tracking-wider">Product</th>
                <th className="text-left py-3 px-4 text-[12px] font-semibold text-slate-500 uppercase tracking-wider">Category</th>
                <th className="text-left py-3 px-4 text-[12px] font-semibold text-slate-500 uppercase tracking-wider">Terms</th>
                <th className="text-right py-3 px-5 text-[12px] font-semibold text-slate-500 uppercase tracking-wider"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {isLoading ? (
                <tr><td colSpan={4} className="py-20 text-center text-slate-400">Loading products...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={4} className="py-20 text-center text-slate-400">No products found</td></tr>
              ) : filtered.map((p) => (
                <tr key={p.id} className="hover:bg-gray-50/70 transition-colors group">
                  <td className="py-3.5 px-5">
                    <div className="flex items-center gap-3">
                      <div className={`w-9 h-9 rounded-lg bg-orange-50 border border-orange-100 flex items-center justify-center flex-shrink-0 text-orange-700`}>
                        <Box className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-[14px] font-semibold text-navy-900">{p.name}</p>
                        {!p.isActive && <p className="text-xs text-muted-foreground">Inactive</p>}
                      </div>
                    </div>
                  </td>
                  <td className="py-3.5 px-4"><span className="text-[12px] font-medium text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-full">{p.loanType}</span></td>
                  <td className="py-3.5 px-4 text-[13px] text-slate-600">
                    <div className="font-medium text-navy-900">{p.numberOfWeeks}W</div>
                    <div className="text-[12px] mt-0.5 text-slate-500">{termRate(p.multiplier)}% {p.interestMethod === "DECLINING_BALANCE" || p.calculationMethod !== "FLAT" ? "Reducing balance" : "Flat"}</div>
                  </td>
                  <td className="py-3.5 px-5 text-right">
                    <div className="flex items-center justify-end gap-3 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button onClick={() => { setEditingProduct(p); setDrawerOpen(true); }} className="p-1.5 text-slate-400 hover:text-brand-600 hover:bg-brand-50 rounded-md transition-colors"><Edit className="w-4 h-4" /></button>
                      <button onClick={() => handleDelete(p.id)} className="p-1.5 text-slate-400 hover:text-danger-600 hover:bg-danger-50 rounded-md transition-colors"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <AddProductDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} editProduct={editingProduct} onSuccess={saved => {
        setSearch("")
        setProducts(current => current.some(product => product.id === saved.id)
          ? current.map(product => product.id === saved.id ? saved : product)
          : [saved, ...current])
      }} />
    </div>
  )
}
