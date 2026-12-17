"use client"

import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { addGroupMember } from "@/app/actions/groups"

export function AddGroupMemberForm({ groupId, availableMembers }: { groupId: string, availableMembers: any[] }) {
  const [isPending, setPending] = useState(false)
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  
  const [memberId, setMemberId] = useState("")

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!memberId || isPending) return
    setError(null)
    
    setPending(true)
    try {
      const result = await addGroupMember(groupId, memberId, "MEMBER")
      if (result?.error) {
        setError(result.error)
      } else {
        setMemberId("")
        void queryClient.invalidateQueries({ queryKey: ["groups"] })
        void queryClient.invalidateQueries({ queryKey: ["members"] })
      }
    } catch {
      setError("Could not add this member. Check the group before trying again.")
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="bg-white rounded-[20px] shadow-subtle-3 p-[32px]">
      <h2 className="text-[20px] font-sans font-medium text-navy-900 mb-6">
        Add Member
      </h2>
      {error && <div role="alert" className="mb-4 text-destructive text-sm">{error}</div>}
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <label className="text-[15px] text-navy-900 font-sans ml-1">Select Member</label>
          <select 
            required
            value={memberId}
            onChange={e => setMemberId(e.target.value)}
            className="bg-white border border-[#ececec] rounded-[16px] px-[16px] py-[14px] text-[16px] text-navy-900 outline-none focus:border-navy-900 appearance-none"
          >
            <option value="" disabled className="text-slate-300">Choose available member</option>
            {availableMembers.map(m => (
              <option key={m.id} value={m.id}>{m.name} ({m.memberNumber || 'N/A'})</option>
            ))}
          </select>
        </div>

        <div className="pt-4">
          <button 
            type="submit"
            disabled={isPending || !memberId || availableMembers.length === 0}
            className="w-full flex items-center justify-center bg-navy-900 text-white rounded-full px-[20px] py-[14px] text-[16px] font-sans transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {isPending ? "Adding..." : "Add Member"}
          </button>
        </div>
      </form>
    </div>
  )
}
