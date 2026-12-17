"use client"

import { notify } from "@/components/operation-notification"
import { useState, useEffect, useRef } from "react"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { Member, Centre } from "@/lib/types"
import { Search, Plus, X, ChevronDown, Users, MapPin, Hash, Pencil, Trash2 } from "lucide-react"

type MemberListItem = Member & {
  centre: Centre
  groupMemberships: { group: { id: string; name: string; groupNumber: number } }[]
}

// â”€â”€â”€ Helper â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function initials(name: string) {
  return name
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("")
}

const AVATAR_COLORS = [
  "bg-brand-600", "bg-navy-700", "bg-violet-600",
  "bg-amber-600", "bg-rose-600", "bg-teal-700",
]

function avatarColor(seed: string) {
  let h = 0
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0
  return AVATAR_COLORS[h % AVATAR_COLORS.length]
}

// â”€â”€â”€ Drawer â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const emptyForm = { centreId: "", name: "", nic: "", contact1: "" }

function MemberDrawer({
  open, onClose, centres, onSuccess, member
}: {
  open: boolean
  onClose: () => void
  centres: Centre[]
  onSuccess: () => void
  member?: Member | null
}) {
  const [form, setForm] = useState(emptyForm)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState("")
  const nameRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      if (member) {
        setForm({
          centreId: member.centreId || "",
          name: member.name,
          nic: member.nic || "",
          contact1: member.contact1 || "",
        })
      } else {
        setForm(emptyForm)
      }
      setError("")
      setTimeout(() => nameRef.current?.focus(), 120)
    }
  }, [open, member])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      setSubmitting(true); setError("")
      const res = await fetch(member ? `/api/members/${member.id}` : "/api/members", {
        method: member ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      })
      if (!res.ok) { const d = await res.json(); throw new Error(d.error || (member ? "Failed to update" : "Failed to register")) }
      setForm(emptyForm)
      onSuccess()
      onClose()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 z-40 bg-black/30 backdrop-blur-[2px] transition-opacity duration-300 ${open ? "opacity-100" : "opacity-0 pointer-events-none"}`}
        onClick={onClose}
      />
      {/* Drawer */}
      <aside
        className={`fixed top-0 right-0 z-50 h-full w-full sm:w-[420px] bg-white dark:bg-slate-900 border-l border-transparent dark:border-slate-800 shadow-2xl flex flex-col transition-transform duration-300 ease-in-out ${open ? "translate-x-0" : "translate-x-full"}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-gray-100 dark:border-slate-800">
          <div>
            <h2 className="text-[17px] font-semibold text-navy-900 dark:text-white">{member ? "Edit Member" : "Register Member"}</h2>
            <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-0.5">{member ? "Update member details" : "Add a new community member"}</p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-6 flex flex-col gap-5">

          {error && (
            <div className="text-[13px] text-danger-600 dark:text-rose-400 bg-danger-50 dark:bg-rose-950/40 rounded-lg px-4 py-3 border border-danger-100 dark:border-rose-900/50">
              {error}
            </div>
          )}

          <Field label="Full Name" required>
            <input
              ref={nameRef}
              required
              placeholder="E.g. Kamal Perera"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={inputCls}
            />
          </Field>

          <Field label="Centre" required>
            <div className="relative">
              <select
                required
                value={form.centreId}
                onChange={(e) => setForm({ ...form, centreId: e.target.value })}
                className={`${inputCls} appearance-none pr-10`}
              >
                <option value="" disabled>Select centreâ€¦</option>
                {centres.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.centreCode})</option>
                ))}
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            </div>
          </Field>

          <Field label="National ID">
            <input
              placeholder="Optional"
              value={form.nic}
              onChange={(e) => setForm({ ...form, nic: e.target.value })}
              className={inputCls}
            />
          </Field>

          <Field label="Contact" required>
            <input
              required
              placeholder="077XXXXXXX"
              value={form.contact1}
              onChange={(e) => setForm({ ...form, contact1: e.target.value })}
              className={inputCls}
            />
          </Field>

          <div className="mt-auto pt-4 border-t border-gray-100 dark:border-slate-800 flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-lg border border-gray-200 dark:border-slate-700 text-[14px] font-medium text-slate-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 py-2.5 rounded-lg bg-brand-600 text-white text-[14px] font-medium hover:bg-brand-700 transition-colors disabled:opacity-60"
            >
              {submitting ? "Saving..." : (member ? "Update Member" : "Register Member")}
            </button>
          </div>
        </form>
      </aside>
    </>
  )
}

const inputCls = "w-full bg-gray-50 dark:bg-slate-800/80 border border-gray-200 dark:border-slate-700 rounded-lg px-3 py-2.5 text-[14px] text-navy-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-brand-500 focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-brand-500/10 transition-all"

function Field({ label, children, required }: { label: string; children: React.ReactNode; required?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-[13px] font-medium text-slate-700 dark:text-slate-300">
        {label}{required && <span className="text-danger-500 ml-0.5">*</span>}
      </label>
      {children}
    </div>
  )
}

// â”€â”€â”€ Page â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export default function MembersPage() {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [editingMember, setEditingMember] = useState<Member | null>(null)
  const [search, setSearch] = useState("")
  const [centreFilter, setCentreFilter] = useState("")
  const [groupFilter, setGroupFilter] = useState("")
  const [page, setPage] = useState(1)
  const limit = 10

  const queryClient = useQueryClient()

  const { data: centresData } = useQuery({
    queryKey: ['centres'],
    queryFn: async () => {
      const res = await fetch("/api/centres")
      return res.json()
    }
  })
  
  const centres: Centre[] = centresData?.data || centresData || []

  const { data: groupOptions = [] } = useQuery<{ id: string; name: string; centre: { name: string } }[]>({
    queryKey: ["groups", "options", centreFilter],
    queryFn: async () => {
      const params = new URLSearchParams({ view: "options" })
      if (centreFilter) params.set("centreId", centreFilter)
      const response = await fetch("/api/groups?" + params.toString())
      if (!response.ok) throw new Error("Could not load group options.")
      return response.json()
    },
  })

  const { data: membersRes, isLoading, isFetching } = useQuery({
    queryKey: ['members', page, limit, centreFilter, groupFilter],
    queryFn: async () => {
      const params = new URLSearchParams({ page: page.toString(), limit: limit.toString() })
      if (centreFilter) params.set("centreId", centreFilter)
      if (groupFilter) params.set("groupId", groupFilter)
      const res = await fetch(`/api/members?${params.toString()}`)
      return res.json()
    }
  })

  const members: MemberListItem[] = membersRes?.data || []
  const total = membersRes?.meta?.total || 0
  const totalPages = membersRes?.meta?.totalPages || 1

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this member?")) return
    try {
      const res = await fetch(`/api/members/${id}`, { method: "DELETE" })
      if (!res.ok) {
        const d = await res.json()
        throw new Error(d.error || "Failed to delete")
      }
      queryClient.invalidateQueries({ queryKey: ["members"] })
    } catch (err: any) {
      notify(err.message)
    }
  }

  // Search within the selected page.
  const filtered = members.filter((m) => {
    const q = search.toLowerCase()
    const matchSearch =
      !q ||
      m.name.toLowerCase().includes(q) ||
      (m.nic ?? "").toLowerCase().includes(q) ||
      (m.memberNumber ?? "").toLowerCase().includes(q)
    return matchSearch
  })

  return (
    <div className="flex flex-col h-full">

      {/* -- Page Header -- */}
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-[26px] font-bold text-navy-900 dark:text-white tracking-tight">Members</h1>
          <p className="text-[14px] text-slate-500 dark:text-slate-400 mt-0.5">
            {isLoading ? "Loading..." : `${total} registered member${total !== 1 ? "s" : ""} across ${centres.length} centre${centres.length !== 1 ? "s" : ""}`}
          </p>
        </div>
        <button
          onClick={() => { setEditingMember(null); setDrawerOpen(true); }}
          className="flex items-center gap-2 bg-brand-600 hover:bg-brand-700 text-white text-[14px] font-medium px-4 py-2.5 rounded-lg shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          Add Member
        </button>
      </div>

      {/* -- Search + Filters -- */}
      <div className="flex flex-col sm:flex-row gap-3 mb-5">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            placeholder="Search by name, NIC, or member no..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2.5 text-[14px] bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-lg text-navy-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/10 transition-all"
          />
        </div>

        <div className="relative">
          <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          <select
            value={centreFilter}
            onChange={(e) => { setCentreFilter(e.target.value); setGroupFilter(""); setPage(1); }}
            className="pl-9 pr-8 py-2.5 text-[14px] bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-lg text-navy-900 dark:text-slate-100 appearance-none outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/10 cursor-pointer transition-all"
          >
            <option value="">All Centres</option>
            {centres.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
        </div>

        <div className="relative">
          <Hash className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          <select
            value={groupFilter}
            onChange={(e) => { setGroupFilter(e.target.value); setPage(1) }}
            className="pl-9 pr-8 py-2.5 text-[14px] bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-lg text-navy-900 dark:text-slate-100 appearance-none outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/10 cursor-pointer transition-all"
          >
            <option value="">All Groups</option>
            {groupOptions.map(group => <option key={group.id} value={group.id}>{group.name} ({group.centre.name})</option>)}
          </select>
          <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
        </div>
      </div>

      {/* -- Table -- */}
      <div className="flex-1 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm flex flex-col">
        <div className="overflow-x-auto flex-1">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-100 dark:border-slate-800 bg-gray-50/80 dark:bg-slate-800/60">
                <th className="text-left py-3 px-5 text-[12px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider w-[260px]">Member</th>
                <th className="text-left py-3 px-4 text-[12px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Member No.</th>
                <th className="text-left py-3 px-4 text-[12px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Centre</th>
                <th className="text-left py-3 px-4 text-[12px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Group</th>
                <th className="text-left py-3 px-4 text-[12px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">NIC</th>
                <th className="text-left py-3 px-4 text-[12px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Status</th>
                <th className="text-right py-3 px-5 text-[12px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50 dark:divide-slate-800/60">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="py-20 text-center">
                    <div className="inline-flex flex-col items-center gap-3 text-slate-400">
                      <div className="w-6 h-6 border-2 border-brand-600 border-t-transparent rounded-full animate-spin" />
                      <span className="text-[14px]">Loading members...</span>
                    </div>
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-20 text-center">
                    <div className="inline-flex flex-col items-center gap-3 text-slate-400">
                      <Users className="w-10 h-10 text-slate-200 dark:text-slate-700" />
                      <div>
                        <p className="text-[15px] font-medium text-slate-600 dark:text-slate-300">No members found</p>
                        <p className="text-[13px] text-slate-400 dark:text-slate-500 mt-1">
                          {search || centreFilter || groupFilter ? "Try adjusting your filters" : "Register your first member to get started"}
                        </p>
                      </div>
                      {!search && !centreFilter && !groupFilter && (
                        <button
                          onClick={() => setDrawerOpen(true)}
                          className="mt-2 flex items-center gap-1.5 text-[13px] font-medium text-brand-600 hover:text-brand-700"
                        >
                          <Plus className="w-4 h-4" /> Add Member
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((m) => {
                  const centre = centres.find((c) => c.id === m.centreId) || m.centre
                  const color = avatarColor(m.id)
                  return (
                    <tr key={m.id} className="hover:bg-gray-50/70 dark:hover:bg-slate-800/40 transition-colors group">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-3">
                          <div className={`w-9 h-9 rounded-full ${color} flex items-center justify-center flex-shrink-0`}>
                            <span className="text-[12px] font-bold text-white">{initials(m.name)}</span>
                          </div>
                          <div>
                            <Link
                              href={`/app/members/${m.id}`}
                              className="text-[14px] font-semibold text-navy-900 dark:text-slate-100 hover:text-brand-600 dark:hover:text-brand-400 transition-colors"
                            >
                              {m.name}
                            </Link>
                            {m.contact1 && (
                              <p className="text-[12px] text-slate-400 dark:text-slate-500 mt-0.5">{m.contact1}</p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <Link href={`/app/members/${m.id}`} className="text-[13px] font-mono text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 hover:underline transition-colors">
                          {m.memberNumber ?? "-"}
                        </Link>
                      </td>
                      <td className="py-3.5 px-4">
                        {centre ? (
                          <span className="inline-flex items-center gap-1.5 text-[13px] text-slate-600 dark:text-slate-300">
                            <MapPin className="w-3 h-3 text-slate-400" />
                            {centre.name}
                          </span>
                        ) : (
                          <span className="text-[13px] text-slate-300 dark:text-slate-600">-</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        {m.groupMemberships.length ? (
                          <div className="flex flex-wrap gap-1">
                            {m.groupMemberships.map(({ group }) => (
                              <Link key={group.id} href={"/app/groups/" + group.id} className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-foreground hover:underline">
                                {group.name}
                              </Link>
                            ))}
                          </div>
                        ) : (
                          <span className="text-sm text-muted-foreground">{m.groupNumber ? "Legacy G" + m.groupNumber : "—"}</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="text-[13px] font-mono text-slate-500 dark:text-slate-400">{m.nic || "-"}</span>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium bg-success-50 dark:bg-emerald-950/50 text-success-700 dark:text-emerald-400 border border-transparent dark:border-emerald-900/40 px-2.5 py-1 rounded-full">
                          <span className="w-1.5 h-1.5 rounded-full bg-success-500" />
                          Active
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => { setEditingMember(m); setDrawerOpen(true); }}
                            className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-brand-50 dark:hover:bg-slate-800 text-slate-400 hover:text-brand-600 dark:hover:text-brand-400 transition-colors"
                            title="Edit Member"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(m.id)}
                            className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-danger-50 dark:hover:bg-slate-800 text-slate-400 hover:text-danger-600 dark:hover:text-danger-400 transition-colors"
                            title="Delete Member"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Table Footer with Pagination */}
        <div className="px-5 py-3 border-t border-gray-100 dark:border-slate-800 bg-gray-50/60 dark:bg-slate-900/60 flex items-center justify-between">
          <span className="text-[13px] text-slate-500 dark:text-slate-400 flex items-center gap-2">
            Showing {filtered.length} of {total} members
            {isFetching && <span className="inline-block w-3 h-3 border-2 border-brand-600 border-t-transparent rounded-full animate-spin ml-2"></span>}
          </span>
          <div className="flex gap-1">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page === 1}
              className="px-3 py-1.5 rounded-md border border-gray-200 dark:border-slate-800 text-[13px] font-medium text-slate-600 dark:text-slate-300 disabled:opacity-50 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
            >
              Previous
            </button>
            <button
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="px-3 py-1.5 rounded-md border border-gray-200 dark:border-slate-800 text-[13px] font-medium text-slate-600 dark:text-slate-300 disabled:opacity-50 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      <MemberDrawer
        open={drawerOpen}
        onClose={() => { setDrawerOpen(false); setEditingMember(null); }}
        centres={centres}
        member={editingMember}
        onSuccess={() => queryClient.invalidateQueries({ queryKey: ['members'] })}
      />
    </div>
  )
}
