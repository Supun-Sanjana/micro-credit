"use client"

import { useState } from "react"
import { changeGroupMemberRole, removeGroupMember } from "@/app/actions/groups"
import Link from "next/link"
import { useQueryClient } from "@tanstack/react-query"
import { notify } from "@/components/operation-notification"
import type { GroupMembershipRole } from "@prisma/client"

export function GroupMemberRow({ membership }: { membership: any }) {
  const [isPending, setPending] = useState(false)
  const queryClient = useQueryClient()

  const update = async (mutation: () => Promise<{ error?: string; success?: boolean }>) => {
    if (isPending) return
    setPending(true)
    try {
      const result = await mutation()
      if (result.error) notify(result.error)
      else {
        void queryClient.invalidateQueries({ queryKey: ["groups"] })
        void queryClient.invalidateQueries({ queryKey: ["members"] })
      }
    } catch {
      notify("Could not update the membership. Reload the group to check its current status.")
    } finally {
      setPending(false)
    }
  }

  const handleRoleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const role = e.target.value as GroupMembershipRole
    void update(() => changeGroupMemberRole(membership.id, role))
  }

  const handleRemove = () => {
    if (!confirm("Remove " + membership.member.name + " from this group?")) return
    void update(() => removeGroupMember(membership.id))
  }

  return (
    <tr className="border-b border-border/40 last:border-0">
      <td className="py-5 pr-4">
        <Link href={`/app/members/${membership.member.id}`} className="text-[16px] font-sans text-navy-900 hover:text-slate-500 transition-colors">
          {membership.member.memberNumber || 'N/A'}
        </Link>
      </td>
      <td className="py-5 pr-4 text-[16px] font-sans text-navy-900">
        {membership.member.name}
      </td>
      <td className="py-5 pr-4 text-[16px] font-sans text-slate-500">
        {membership.member.contact1 || '—'}
      </td>
      <td className="py-5 pr-4 text-[16px] font-sans text-slate-500">
        {new Date(membership.joinedAt).toLocaleDateString()}
      </td>
      <td className="py-5 pr-4">
        <select
          value={membership.role}
          onChange={handleRoleChange}
          disabled={isPending || membership.status !== "ACTIVE"}
          className="bg-transparent text-[14px] font-sans text-navy-900 border border-[#ececec] rounded-[8px] px-[8px] py-[4px] outline-none"
        >
          <option value="MEMBER">Member</option>
          <option value="LEADER">Leader</option>
          <option value="ASSISTANT_LEADER">Assistant Leader</option>
        </select>
      </td>
      <td className="py-5 pr-4">
        <span className={`text-[12px] font-sans px-2 py-1 rounded-full ${
          membership.status === 'ACTIVE' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'
        }`}>
          {membership.status}
        </span>
      </td>
      <td className="py-5 pr-4">
        {membership.status === "ACTIVE" && (
          <button
            onClick={handleRemove}
            disabled={isPending}
            className="text-red-600 text-[14px] hover:underline disabled:opacity-50"
          >
            {isPending ? 'Removing...' : 'Remove'}
          </button>
        )}
      </td>
    </tr>
  )
}
