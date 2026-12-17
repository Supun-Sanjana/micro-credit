export function nextMemberSequences(members: { memberNumber: string }[]) {
  const next = new Map<string, number>()
  for (const { memberNumber } of members) {
    const match = /^(.+)\/(\d+)$/.exec(memberNumber)
    if (!match) continue
    const [, code, suffix] = match
    const current = Number(suffix)
    if (Number.isSafeInteger(current)) next.set(code, Math.max(next.get(code) ?? 1, current + 1))
  }
  return next
}

export function formatMemberNumber(centreCode: string, sequence: number) {
  return centreCode + "/" + String(sequence).padStart(3, "0")
}
