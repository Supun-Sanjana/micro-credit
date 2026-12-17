import { getCurrentOrganizationUser } from "@/lib/current-organization-user"
import { canManageOrganization } from "@/lib/organization-roles"
import { getScopedDal } from "@/lib/dal"
import prisma from "@/lib/prisma"
import Link from "next/link"
import { ArrowRight, TrendingUp, Users, DollarSign, Wallet, FileText, Activity } from "lucide-react"
import { FinancialChart } from "@/components/financial-chart"
import { getFinancialFlowData } from "@/lib/financial-flow"

export default async function DashboardPage() {
  const user = await getCurrentOrganizationUser()
  
  if (user?.role === "FIELD_OFFICER") {
    const dal = await getScopedDal()
    const officerId = dal.userId
    
    // Fetch assigned centres (scoped to organization for security)
    const assignedCentres = await dal.prisma.centre.findMany({
      where: { officerId },
      include: {
        members: {
          include: {
            loans: {
              where: { status: { in: ['ACTIVE', 'OVERDUE'] } },
              include: {
                repaymentSchedule: {
                  where: { isPaid: false, scheduledDate: { lte: new Date() } }
                }
              }
            }
          }
        }
      }
    })
    
    let totalTarget = 0
    let totalOverdue = 0
    let centresList: any[] = []
    
    const today = new Date()
    today.setHours(0,0,0,0)

    for (const c of assignedCentres) {
      let centreTarget = 0
      for (const m of c.members) {
        for (const l of m.loans) {
          for (const s of l.repaymentSchedule) {
            const isToday = s.scheduledDate.getTime() === today.getTime()
            if (isToday) {
              totalTarget += Number(s.scheduledAmount)
              centreTarget += Number(s.scheduledAmount)
            } else if (s.scheduledDate < today) {
              totalOverdue += Number(s.scheduledAmount)
              totalTarget += Number(s.scheduledAmount)
              centreTarget += Number(s.scheduledAmount)
            }
          }
        }
      }
      centresList.push({ id: c.id, name: c.name, target: centreTarget, membersCount: c.members.length })
    }

    return (
      <div className="flex flex-col gap-8 w-full">
        <div>
          <h1 className="text-[28px] font-serif font-medium tracking-tight text-ink-black mb-1">
            Officer Dashboard
          </h1>
          <p className="text-[15px] text-slate-gray">
            Overview of today's collections and tasks for your assigned centres.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <StatCard title="Today's Target (Incl. Overdue)" value={`LKR ${totalTarget.toLocaleString()}`} delta={<><TrendingUp className="w-3 h-3 mr-1 inline" />${totalOverdue > 0 ? `LKR ${totalOverdue.toLocaleString()} Overdue` : 'On track'}</>} />
          <StatCard title="Assigned Centres" value={`${assignedCentres.length}`} delta={<><ArrowRight className="w-3 h-3 mr-1 inline" />View Itinerary below</>} />
        </div>
        
        <div className="mt-8">
          <h2 className="text-[20px] font-sans font-medium text-ink-black mb-6">Today's Itinerary</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {centresList.map(c => (
              <div key={c.id} className="bg-paper-white rounded-[20px] p-6 shadow-subtle flex flex-col gap-3 border border-[#ececec] dark:border-slate-800">
                <div className="flex justify-between items-start">
                  <div>
                    <h3 className="font-medium text-[16px] text-ink-black">{c.name}</h3>
                    <span className="text-[14px] text-slate-gray">{c.membersCount} members</span>
                  </div>
                  <span className="bg-[#f0f9f4] dark:bg-emerald-950/60 text-[#137333] dark:text-emerald-400 px-3 py-1 rounded-full text-[13px] font-medium">
                    LKR {c.target.toLocaleString()}
                  </span>
                </div>
                <Link href={`/app/collection?centreId=${c.id}`} className="mt-2 flex items-center justify-center gap-2 bg-ink-black text-paper-white py-2 rounded-full text-[14px] font-medium hover:bg-ink-black/90 transition-colors">
                  Open Collection Sheet <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            ))}
            {centresList.length === 0 && (
              <div className="col-span-full py-8 text-center text-slate-gray bg-mist-gray rounded-[20px]">
                No centres assigned to your portfolio yet.
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }

  // Admin View (Default)
  const orgId = user?.organizationId;
  if (!orgId) return <div>Invalid Session</div>;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [
    activeLoans,
    todaysRepayments,
    membersCount,
    savingsAccounts,
    recentAuditLogs,
    financialFlow
  ] = await Promise.all([
    prisma.loan.findMany({ where: { member: { organizationId: orgId }, status: 'ACTIVE' }, select: { outstanding: true } }),
    prisma.loanRepayment.findMany({ 
      where: { 
        organizationId: orgId, 
        paidDate: { gte: today } 
      }, 
      select: { amount: true } 
    }),
    prisma.member.count({ where: { organizationId: orgId } }),
    prisma.savingsAccount.findMany({ where: { organizationId: orgId, status: 'ACTIVE' }, select: { balance: true } }),
    prisma.auditLog.findMany({ where: { organizationId: orgId }, orderBy: { createdAt: 'desc' }, take: 5, include: { user: true } }),
    getFinancialFlowData(orgId)
  ]);

  const setup = canManageOrganization(user.role) ? await getSetupSteps(orgId, membersCount) : []
  const nextStep = setup.find(step => !step.ready)
  const activeCapital = activeLoans.reduce((sum, loan) => sum + Number(loan.outstanding), 0);
  const todayCollections = todaysRepayments.reduce((sum, r) => sum + Number(r.amount), 0);
  const totalSavings = savingsAccounts.reduce((sum, acc) => sum + Number(acc.balance), 0);

  return (
    <div className="flex flex-col gap-6 sm:gap-10 w-full h-full">
      <div>
        <h1 className="text-[28px] font-serif font-medium tracking-tight text-ink-black mb-1">
          Performance Overview
        </h1>
        <p className="text-[15px] text-slate-gray">
          Track lending metrics, savings pool, and overall portfolio health.
        </p>
      </div>

      {nextStep && (
        <section aria-labelledby="setup-title" className="rounded-2xl border bg-card p-5 sm:p-6">
          <h2 id="setup-title" className="text-lg font-semibold text-card-foreground">Set up your organization</h2>
          <p className="mt-1 text-sm text-muted-foreground">{setup.filter(step => step.ready).length} of {setup.length} complete</p>
          <ol className="mt-4 grid gap-2 sm:grid-cols-2">
            {setup.map(step => (
              <li key={step.href}>
                <Link href={step.href} className="flex justify-between items-center gap-2 rounded-lg border p-3 text-sm hover:bg-accent">
                  <span>{step.title}</span>
                  <span className="text-muted-foreground">{step.ready ? "Done" : step === nextStep ? "Next" : "To do"}</span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* Top Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        <StatCard title="Active Capital" value={`LKR ${activeCapital.toLocaleString(undefined, { maximumFractionDigits: 0 })}`} delta={<><TrendingUp className="w-3 h-3 mr-1 inline" />Live Portfolio</>} />
        <StatCard title="Today's Collections" value={`LKR ${todayCollections.toLocaleString(undefined, { maximumFractionDigits: 0 })}`} delta={<><TrendingUp className="w-3 h-3 mr-1 inline" />Real-time Sync</>} />
        <StatCard title="Total Savings" value={`LKR ${totalSavings.toLocaleString(undefined, { maximumFractionDigits: 0 })}`} delta={<><Wallet className="w-3 h-3 mr-1 inline" />Pooled Capital</>} />
        <StatCard title="Registered Members" value={membersCount.toString()} delta={<><Users className="w-3 h-3 mr-1 inline" />Active Community</>} />
      </div>

      {/* Full Width Chart */}
      <div className="bg-paper-white border border-[#ececec] dark:border-slate-800 rounded-[16px] sm:rounded-[24px] p-4 sm:p-8 shadow-sm sm:shadow-subtle-3">
        <FinancialChart 
          data6Months={financialFlow.data6Months} 
          dataThisYear={financialFlow.dataThisYear} 
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8">
        {/* Quick Actions */}
        <div className="lg:col-span-2 flex flex-col gap-5">
          <h2 className="text-[20px] font-serif font-medium tracking-tight text-ink-black">Quick Actions</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <Link href="/app/members" className="group bg-paper-white border border-[#ececec] dark:border-slate-800 rounded-[16px] p-4 sm:p-6 shadow-subtle flex flex-col gap-3 sm:gap-4 hover:border-ink-black transition-colors">
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-[#f4f4f4] dark:bg-slate-800 flex items-center justify-center text-ink-black shrink-0">
                <Users className="w-5 h-5 sm:w-6 sm:h-6" />
              </div>
              <div>
                <h3 className="font-medium text-[16px] sm:text-[17px] text-ink-black group-hover:underline">Manage Members</h3>
                <p className="text-[13px] sm:text-[14px] text-slate-gray mt-1">Register members and view KYC profiles.</p>
              </div>
            </Link>
            
            <Link href="/app/loans" className="group bg-paper-white border border-[#ececec] dark:border-slate-800 rounded-[16px] p-4 sm:p-6 shadow-subtle flex flex-col gap-3 sm:gap-4 hover:border-ink-black transition-colors">
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-[#f4f4f4] dark:bg-slate-800 flex items-center justify-center text-ink-black shrink-0">
                <DollarSign className="w-5 h-5 sm:w-6 sm:h-6" />
              </div>
              <div>
                <h3 className="font-medium text-[16px] sm:text-[17px] text-ink-black group-hover:underline">Disburse Loans</h3>
                <p className="text-[13px] sm:text-[14px] text-slate-gray mt-1">Approve and disburse member loans.</p>
              </div>
            </Link>

            <Link href="/app/accounting" className="group bg-paper-white border border-[#ececec] dark:border-slate-800 rounded-[16px] p-4 sm:p-6 shadow-subtle flex flex-col gap-3 sm:gap-4 hover:border-ink-black transition-colors">
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-[#f4f4f4] dark:bg-slate-800 flex items-center justify-center text-ink-black shrink-0">
                <FileText className="w-5 h-5 sm:w-6 sm:h-6" />
              </div>
              <div>
                <h3 className="font-medium text-[16px] sm:text-[17px] text-ink-black group-hover:underline">General Ledger</h3>
                <p className="text-[13px] sm:text-[14px] text-slate-gray mt-1">View automated double-entry journals.</p>
              </div>
            </Link>

            <Link href="/app/collection" className="group bg-paper-white border border-[#ececec] dark:border-slate-800 rounded-[16px] p-4 sm:p-6 shadow-subtle flex flex-col gap-3 sm:gap-4 hover:border-ink-black transition-colors">
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-[#f4f4f4] dark:bg-slate-800 flex items-center justify-center text-ink-black shrink-0">
                <Activity className="w-5 h-5 sm:w-6 sm:h-6" />
              </div>
              <div>
                <h3 className="font-medium text-[16px] sm:text-[17px] text-ink-black group-hover:underline">Daily Collections</h3>
                <p className="text-[13px] sm:text-[14px] text-slate-gray mt-1">Reconcile field officer daily sheets.</p>
              </div>
            </Link>
          </div>
        </div>

        {/* Recent Activity */}
        <div className="flex flex-col gap-5">
          <h2 className="text-[20px] font-serif font-medium tracking-tight text-ink-black">Recent Activity</h2>
          <div className="bg-paper-white border border-[#ececec] dark:border-slate-800 rounded-[16px] p-4 sm:p-6 shadow-subtle flex flex-col gap-4 sm:gap-5">
            {recentAuditLogs.length === 0 ? (
              <p className="text-[14px] text-slate-gray">No recent activities found.</p>
            ) : (
              recentAuditLogs.map(log => (
                <div key={log.id} className="flex gap-4">
                  <div className="w-2.5 h-2.5 rounded-full bg-[#137333] mt-1.5 flex-shrink-0" />
                  <div>
                    <p className="text-[15px] text-ink-black font-medium leading-tight mb-1">
                      {log.action} {log.entityType}
                    </p>
                    <p className="text-[13px] text-slate-gray">
                      {log.user?.name || log.user?.email || 'System'} &bull; {new Date(log.createdAt).toLocaleDateString()} {new Date(log.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                </div>
              ))
            )}
            
            <Link href="/app/settings/audit-log" className="text-[14px] font-medium text-ink-black hover:underline mt-2 flex items-center">
              View Audit Log <ArrowRight className="w-4 h-4 ml-1" />
            </Link>
          </div>
        </div>

      </div>
    </div>
  )
}

function StatCard({ title, value, delta }: { title: string, value: string, delta: React.ReactNode }) {
  return (
    <div className="bg-paper-white rounded-[16px] sm:rounded-[20px] p-4 sm:p-6 shadow-sm sm:shadow-subtle-3 border border-[#ececec] dark:border-slate-800 sm:border-transparent flex flex-col gap-1 sm:gap-2">
      <span className="text-[13px] sm:text-[15px] font-medium text-slate-gray tracking-wide">{title}</span>
      <span className="text-[28px] sm:text-[32px] font-sans font-medium text-ink-black tracking-[-0.5px] truncate">{value}</span>
      <span className="text-[12px] sm:text-[13px] font-medium text-[#137333] mt-1 sm:mt-2 flex items-center">{delta}</span>
    </div>
  )
}
async function getSetupSteps(organizationId: string, memberCount: number) {
  const [branch, centre, loanProduct, savingsProduct] = await Promise.all([
    prisma.branch.findFirst({ where: { organizationId }, select: { id: true } }),
    prisma.centre.findFirst({ where: { branch: { organizationId } }, select: { id: true } }),
    prisma.loanProduct.findFirst({ where: { organizationId, isActive: true }, select: { id: true } }),
    prisma.savingsProduct.findFirst({ where: { organizationId, isActive: true }, select: { id: true } }),
  ])
  return [
    { title: "Create a branch", href: "/app/branches", ready: !!branch },
    { title: "Create a centre", href: "/app/centres", ready: !!centre },
    { title: "Register a member", href: "/app/members", ready: memberCount > 0 },
    { title: "Configure a loan product", href: "/app/loan-products", ready: !!loanProduct },
    { title: "Configure a savings product", href: "/app/savings-products", ready: !!savingsProduct },
  ]
}
