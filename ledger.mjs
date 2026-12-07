import {validateSalary,validateAllocationDetails} from './salary.mjs'
export const categories = ['餐饮','交通','娱乐','家居','购物','健身','医疗','其他']
export const methods = ['现金','信用卡','PayPay','PASMO','其他']
export const historicalMethods = ['银行卡','Suica']
export const stores = ['budgets','transactions','reservations','weeklyBudgets','allocations','salaryPlans']
export const sections = {
  income: {label:'工资收入', actual:'已到账', target:'预计收入'},
  fixed: {label:'固定费用', actual:'已支付', target:'费用预算'},
  investment: {label:'投资', actual:'已投入', target:'投入目标'},
  savings: {label:'储蓄', actual:'已划拨', target:'储蓄目标'}
}
export const initial = '2026-11-25'
export const yen = n => new Intl.NumberFormat('ja-JP',{style:'currency',currency:'JPY'}).format(n)
const localDate = d => {
  return [d.getFullYear(), d.getMonth()+1, d.getDate()].map(n => String(n).padStart(2,'0')).join('-')
}
export const today = () => localDate(new Date())
export const validDate = d => typeof d === 'string' && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10) === d
export const amount = (n,min=1) => Number.isSafeInteger(n) && n >= min
const iso = d => d.toISOString().slice(0,10)
export function shift(start,n) {
  const d = new Date(start)
  d.setUTCMonth(d.getUTCMonth()+n)
  return iso(d)
}
export function addDays(date,n) {
  const d = new Date(date)
  d.setUTCDate(d.getUTCDate()+n)
  return iso(d)
}
export function cycle(date) {
  const start = date.slice(0,7)+'-25'
  return date < start ? shift(start,-1) : start
}
export function budget(date,totalAmount=0) {
  const startDate = cycle(date)
  const now = new Date().toISOString()
  return {id:startDate,name:'生活费',startDate,endDate:addDays(shift(startDate,1),-1),totalAmount,createdAt:now,updatedAt:now}
}
export function seed() {
  return {
    budgets:[budget(initial,54305)],
    transactions:[],
    reservations:[['protein','REYS 乳清蛋白粉',5500],['atami','热海爵士现场',13000]].map(([id,name,plannedAmount]) =>
      ({id,budgetId:initial,name,plannedAmount,status:'planned',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()})),
    weeklyBudgets:[],
    allocations:[],
    salaryPlans:[]
  }
}
const sum = rows => rows.reduce((total,row) => {
  const next = total + row.amount
  if (!Number.isSafeInteger(next)) throw Error('合计超出可精确计算的范围')
  return next
},0)
export function reservationDisplayOrder(reservations) {
  const ended=reservations.filter(row=>row.status==='closed')
  const time=row=>Number.isFinite(Date.parse(row.closedAt))?Date.parse(row.closedAt):-Infinity
  return [...reservations.filter(row=>row.status!=='closed'),...ended.sort((a,b)=>time(b)-time(a)||0)]
}
export const acceptsPayment = r => Boolean(r && r.status!=='closed' && r.status!=='cancelled')

export function summarize(b,data) {
  const expenses = data.transactions.filter(t => t.budgetId === b.id && t.type === 'expense')
  const reservations = data.reservations.filter(r => r.budgetId === b.id).map(r => {
    const paid = sum(expenses.filter(t => t.reservationId === r.id))
    const outstanding = acceptsPayment(r) ? Math.max(0,r.plannedAmount-paid) : 0
    const status = !acceptsPayment(r) ? r.status : outstanding === 0 ? 'paid' : paid ? 'partial' : 'planned'
    return {...r,paid,outstanding,status,overrun:Math.max(0,paid-r.plannedAmount)}
  })
  const actual = sum(expenses)
  const outstanding = sum(reservations.map(r => ({amount:r.outstanding})))
  const committed = sum([{amount:actual},{amount:outstanding}])
  return {actual,outstanding,available:b.totalAmount-committed,reservations,expenses}
}
export function closeReservation(data,id,expected,closedAt=new Date().toISOString()) {
  const reservation=data.reservations.find(row=>row.id===id)
  if(!acceptsPayment(reservation)) throw Error('此预留已结束、取消或移除')
  const b=data.budgets.find(row=>row.id===reservation.budgetId)
  const latest=summarize(b,data).reservations.find(row=>row.id===id)
  if(latest.name!==expected.name||latest.plannedAmount!==expected.plannedAmount||latest.paid!==expected.paid||latest.outstanding!==expected.outstanding) {
    throw Error('预留或付款金额已变更，请关闭窗口后重新确认')
  }
  return {...data,reservations:data.reservations.map(row=>row.id===id?
    {...row,status:'closed',closedAt,updatedAt:closedAt}:row)}
}

export function livingBreakdown(total, {expenses, outstanding, available, actual}) {
  const byCategory = new Map()
  for (const {category, amount} of expenses) {
    byCategory.set(category, (byCategory.get(category) ?? 0) + amount)
  }
  const spendWidth = total ? Math.min(actual,total) / total * 100 : 0
  const reserveWidth = total ? Math.min(outstanding,Math.max(0,total-actual)) / total * 100 : 0
  const availableWidth = total ? Math.max(0, available) / total * 100 : 0
  const items = categories.filter(category => byCategory.has(category)).map(category => ({
    kind: 'spent',
    category,
    amount: byCategory.get(category),
    width: byCategory.get(category) / actual * spendWidth
  }))
  items.push(
    {kind:'available', amount:Math.max(0, available), width:availableWidth},
    {kind:'reserved', amount:outstanding, width:reserveWidth}
  )
  return {
    items: items.map(item => ({...item, percent:total ? item.amount / total * 100 : null})),
    actualOverrun: Math.max(0,actual-total),
    actualOverrunPercent: total ? Math.max(0,actual-total) / total * 100 : null,
    availableShortfall: actual<=total ? Math.max(0,-available) : 0
  }
}
export function weekRanges(b) {
  const ranges=[]
  for(let start=b.startDate;start<=b.endDate;start=addDays(start,7)) {
    const end=addDays(start,6)
    ranges.push({start,end:end<b.endDate?end:b.endDate})
  }
  return ranges
}
const days=(start,end)=>(Date.parse(end)-Date.parse(start))/86400000+1
function share(value,count,divisor) {
  return BigInt(value)*BigInt(count)/BigInt(divisor)
}
function initialWeekBudget(b,week,available) {
  const balance=BigInt(Math.max(0,available))
  const divisor=BigInt(days(week.start,b.endDate))
  return Number((balance*BigInt(days(week.start,week.end))+divisor/2n)/divisor)
}
function weekStartBalance(b,data,start,day,estimated) {
  const localDay=value=>{
    const d=new Date(value)
    return Number.isFinite(d.getTime())?localDate(d):''
  }
  const reservations=estimated?data.reservations.flatMap(row=>{
    if(row.budgetId!==b.id) return [row]
    const created=localDay(row.createdAt)
    if(created>=start&&created<=day) return []
    const ended=localDay(row.closedAt||row.deletedAt)
    return ended>=start&&ended<=day?[{...row,status:'planned'}]:[row]
  }):data.reservations
  return summarize(b,{...data,reservations,transactions:data.transactions.filter(t=>t.date<start)}).available
}

// All ledger mutations take a checkpoint before editing. A checkpoint confirms that
// the stored ledger state can be used for openings after the last observed day.
export function captureWeeklyBudgets(data,day) {
  let snapshots=data.weeklyBudgets
  let changed=false
  const budgets=data.budgets.map(b=>{
    if(day<b.startDate) return b
    const observed=b.weeklyObservedOn
    if(observed===day||observed>b.endDate||observed>day) return b
    for(const week of weekRanges(b)) {
      if(week.start>day) break
      const existing=snapshots.find(row=>row.budgetId===b.id&&row.startDate===week.start)
      if(existing?.initialAmount!==undefined) continue
      const verified=Boolean(observed&&observed<week.start)
      const current=day<=week.end
      if(!verified&&!current) continue
      const snapshot={...existing,id:existing?.id??crypto.randomUUID(),budgetId:b.id,
        startDate:week.start,endDate:week.end,
        initialAmount:initialWeekBudget(b,week,weekStartBalance(b,data,week.start,day,!verified)),
        ...(verified?{}:{estimated:true})}
      snapshots=existing?snapshots.map(row=>row===existing?snapshot:row):[...snapshots,snapshot]
    }
    changed=true
    return {...b,weeklyObservedOn:day}
  })
  return changed?{...data,budgets,weeklyBudgets:snapshots}:data
}

export function weeklyExpenseRows(b,data) {
  const reserved=new Map(data.reservations.filter(row=>row.budgetId===b.id).map(row=>[row.id,row.plannedAmount]))
  const expenses=summarize(b,data).expenses.sort((a,c)=>a.date.localeCompare(c.date)||
    (a.createdAt??'').localeCompare(c.createdAt??'')||a.id.localeCompare(c.id))
  return expenses.flatMap(row=>{
    const balance=reserved.get(row.reservationId)??0
    const covered=Math.min(balance,row.amount)
    if(covered) reserved.set(row.reservationId,balance-covered)
    return covered===row.amount?[]:[covered?{...row,amount:row.amount-covered,weeklyShare:true}:row]
  })
}

export function weeks(b,data,day=today()) {
  const expenses=weeklyExpenseRows(b,data)
  const result=weekRanges(b).map(({start,end})=>{
    const rows=expenses.filter(t=>t.date>=start&&t.date<=end)
    const snapshot=data.weeklyBudgets.find(w=>w.budgetId===b.id&&w.startDate===start)
    const planned=snapshot?.initialAmount
    const actual=sum(rows)
    return {start,end,actual,planned,estimated:Boolean(snapshot?.estimated),
      status:day<start?'future':day>end?'past':'current',
      remaining:planned===undefined?undefined:planned-actual,
      categories:Object.fromEntries(categories.map(c=>[c,sum(rows.filter(t=>t.category===c))]))}
  })
  const current=result.find(row=>row.status==='current')
  if(!current) return result
  const spendable=Math.max(0,summarize(b,data).available)
  current.canSpend=current.remaining===undefined?undefined:current.remaining<0?current.remaining:Math.min(current.remaining,spendable)
  const future=result.filter(row=>row.status==='future')
  if(!future.length||current.canSpend===undefined) return result
  const available=spendable-Math.max(0,current.canSpend)
  const divisor=days(future[0].start,b.endDate)
  const parts=future.map(row=>{
    const count=days(row.start,row.end)
    row.planned=Number(share(available,count,divisor))
    return {row,remainder:(BigInt(available)*BigInt(count))%BigInt(divisor)}
  }).sort((a,c)=>Number(c.remainder-a.remainder)||a.row.start.localeCompare(c.row.start))
  const remainder=available-parts.reduce((total,{row})=>total+row.planned,0)
  for(const part of parts.slice(0,remainder)) part.row.planned++
  return result
}
export function sectionTotal(b,section,data) {
  const entries=data.allocations.filter(row=>row.budgetId===b.id&&row.section===section)
  const goal=entries.find(row=>row.kind==='goal')
  const records=entries.filter(row=>row.kind==='record')
  return {goal,records,actual:sum(records)}
}

export function allocationPlans(b,data,section) {
  const {records}=sectionTotal(b,section,data)
  const payments=new Map(records.filter(row=>row.planId).map(row=>[row.planId,row]))
  return data.allocations.filter(row=>row.budgetId===b.id&&row.section===section&&row.kind==='plan')
    .map(row=>({...row,payment:payments.get(row.id)}))
}

export function fixedPlanSummary(b,data) {
  const plans=allocationPlans(b,data,'fixed')
  return {plans,expected:sum(plans),pending:sum(plans.filter(row=>!row.payment)),afterPayroll:sum(plans.filter(row=>!row.beforeIncome))}
}

export function ordinaryTransactions(rows,data) {
  const reservations=new Map(data.reservations.map(row=>[row.id,row]))
  return rows.filter(row=>!acceptsPayment(reservations.get(row.reservationId)))
}
export function expenseReport(b,data,filters={}) {
  const inDates=row=>(!filters.from||row.date>=filters.from)&&(!filters.to||row.date<=filters.to)
  const living=data.transactions.filter(row=>row.budgetId===b.id&&inDates(row)&&
    (!filters.category||row.category===filters.category)&&(!filters.paymentMethod||row.paymentMethod===filters.paymentMethod))
  const fixed=filters.paymentMethod||(filters.category&&filters.category!=='固定费用')?[]:
    sectionTotal(b,'fixed',data).records.filter(inDates)
  const actual=sum([...living.filter(row=>row.type==='expense'),...fixed])
  return {actual,rows:[...living,...fixed.map(row=>({...row,type:'fixed'}))]}
}
export function copyFixedPlans(b,data,id=()=>crypto.randomUUID()) {
  const previous=data.budgets.find(row=>row.startDate===shift(b.startDate,-1))
  const source=previous?fixedPlanSummary(previous,data).plans:[]
  const current=fixedPlanSummary(b,data).plans
  const collected=new Set(current.map(row=>row.lineage||row.id))
  const names=new Map()
  const matched=new Map()
  for(const item of current.filter(row=>!row.lineage)) {
    const name=item.description.trim().normalize('NFKC').toLowerCase()
    if(!names.has(name)) names.set(name,[])
    names.get(name).push(item)
  }
  const rows=[]
  for(const item of source) {
    const lineage=item.lineage||item.id
    const name=item.description.trim().normalize('NFKC').toLowerCase()
    if(collected.has(lineage)) continue
    const match=names.get(name)?.shift()
    if(match) {
      matched.set(match.id,lineage)
      collected.add(lineage)
      continue
    }
    const day=Number(item.date.slice(-2))
    const month=day>=25?b.startDate.slice(0,7):b.endDate.slice(0,7)
    const last=Number(addDays(shift(month+'-25',1).slice(0,7)+'-01',-1).slice(-2))
    const date=month+'-'+String(Math.min(day,last)).padStart(2,'0')
    rows.push({id:id(),kind:'plan',section:'fixed',budgetId:b.id,lineage,description:item.description,amount:item.amount,date,beforeIncome:Boolean(item.beforeIncome)})
    collected.add(lineage)
  }
  const allocations=data.allocations.map(row=>matched.has(row.id)?{...row,lineage:matched.get(row.id)}:row)
  return {data:{...data,allocations:[...allocations,...rows]},added:rows.length,source:source.length}
}

export function recordFixedPayment(data,planId,payment) {
  return recordAllocationPayment(data,'fixed',planId,payment)
}
export function recordAllocationPayment(data,section,planId,payment) {
  const plan=data.allocations.find(row=>row.id===planId&&row.kind==='plan'&&row.section===section)
  if(!plan) throw Error('此计划已移除')
  if(data.allocations.some(row=>row.kind==='record'&&row.planId===planId)) throw Error('此项已确认扣款')
  return {...data,allocations:[...data.allocations,{
    ...payment,kind:'record',budgetId:plan.budgetId,section,planId,description:plan.description
  }]}
}

export function undoFixedPayment(data,paymentId) {
  return undoAllocationPayment(data,'fixed',paymentId)
}
export function undoAllocationPayment(data,section,paymentId) {
  const payment=data.allocations.find(row=>row.id===paymentId&&row.kind==='record'&&row.section===section&&row.planId)
  if(!payment) throw Error('这笔确认付款已撤回或不存在')
  return {...data,allocations:data.allocations.filter(row=>row!==payment)}
}

export function applySalaryPlan(data,plan) {
  validateSalary(plan)
  const budget=data.budgets.find(row=>row.id===plan.id)
  if(!budget||fixedPlanSummary(budget,data).afterPayroll!==plan.fixed) throw Error('固定支出已变更，请重新确认')
  verifySpecialExpense(data,plan.id,plan.specialName,plan.special)
  return {...data,salaryPlans:[...data.salaryPlans.filter(row=>row.id!==plan.id),plan],
    budgets:data.budgets.map(row=>row.id===plan.id?{...row,totalAmount:plan.living,updatedAt:plan.appliedAt}:row)}
}

export function verifySpecialExpense(data,budgetId,name,special) {
  const key=text=>text.normalize('NFKC').replace(/\s+/g,'').toLowerCase()
  if(special>0&&data.reservations.some(row=>row.budgetId===budgetId&&
    row.status!=='cancelled'&&key(row.name)===key(name))) throw Error('同名专项已在生活费预留中，请先核对以免重复占用预算')
}

export function validate(data) {
  for(const key of stores) {
    if(!Array.isArray(data?.[key])) throw Error('缺少数据表 '+key)
    const ids=new Set()
    for(const row of data[key]) {
      if(typeof row?.id!=='string'||!row.id.trim()||ids.has(row.id)) throw Error('无效或重复 ID '+key)
      ids.add(row.id)
    }
  }
  const starts=new Set()
  const budgets=new Map(data.budgets.map(b=>[b.id,b]))
  const reservations=new Map(data.reservations.map(r=>[r.id,r]))
  for(const b of data.budgets) {
    if(!validDate(b.startDate)||!validDate(b.endDate)||b.startDate!==cycle(b.startDate)||
       b.endDate!==budget(b.startDate).endDate||!amount(b.totalAmount,0)||starts.has(b.startDate)) throw Error('无效或重复账期')
    for(const field of ['investment','savings']) {
      if(b.salaryDetails?.[field]!==undefined) validateAllocationDetails(b.salaryDetails[field],1)
    }
    if(b.investmentBudget!==undefined&&!amount(b.investmentBudget,0)) throw Error('投资总预算必须为非负整数日元')
    if(b.weeklyObservedOn!==undefined&&(!validDate(b.weeklyObservedOn)||b.weeklyObservedOn<b.startDate)) throw Error('无效的周预算核对日期')
    starts.add(b.startDate)
  }
  for(const r of data.reservations) {
    if(!budgets.has(r.budgetId)||!amount(r.plannedAmount)||typeof r.name!=='string'||!r.name.trim()||
       !['planned','partial','partially paid','paid','cancelled','closed'].includes(r.status)) throw Error('无效的预留')
  }
  const weekKeys=new Set()
  for(const w of data.weeklyBudgets) {
    const b=budgets.get(w.budgetId)
    const key=JSON.stringify([w.budgetId,w.startDate])
    if(!b||weekKeys.has(key)||(w.plannedAmount===undefined&&w.initialAmount===undefined)||
       (w.plannedAmount!==undefined&&!amount(w.plannedAmount,0))||
       (w.initialAmount!==undefined&&!amount(w.initialAmount,0))||
       (w.estimated!==undefined&&(typeof w.estimated!=='boolean'||w.initialAmount===undefined))||
       !weekRanges(b).some(x=>x.start===w.startDate&&x.end===w.endDate)) throw Error('无效或重复的周预算')
    weekKeys.add(key)
  }
  for(const t of data.transactions) {
    const b=budgets.get(t.budgetId)
    const r=reservations.get(t.reservationId)
    if(!b||!validDate(t.date)||t.date<b.startDate||t.date>b.endDate||!amount(t.amount)||
       !['expense','transfer'].includes(t.type)||![...methods,...historicalMethods].includes(t.paymentMethod)||
       (t.type==='expense'&&!categories.includes(t.category))||
       (t.reservationId&&(!r||r.budgetId!==b.id||t.type!=='expense'))) throw Error('无效交易 '+t.id)
  }
  const goals=new Set()
  const paidPlans=new Set()
  const plansById=new Map(data.allocations.filter(row=>row.kind==='plan').map(row=>[row.id,row]))
  for(const row of data.allocations) {
    const b=budgets.get(row.budgetId)
    if(!b||!Object.hasOwn(sections,row.section)||!amount(row.amount)||!['goal','record','plan'].includes(row.kind)||
       (row.kind==='plan'&&!['fixed','investment'].includes(row.section))) throw Error('无效的总账记录')
    if(row.planId) {
      const plan=plansById.get(row.planId)
      if(row.kind!=='record'||plan?.section!==row.section||plan.budgetId!==b.id||paidPlans.has(row.planId)) {
        throw Error('关联的固定费用计划无效或已确认扣款')
      }
      paidPlans.add(row.planId)
    }
    if(row.kind==='goal') {
      const key=JSON.stringify([row.budgetId,row.section])
      if(goals.has(key)) throw Error('同一区块只能有一个当期目标')
      goals.add(key)
    } else if(!validDate(row.date)||row.date<b.startDate||row.date>b.endDate||typeof row.description!=='string'||!row.description.trim()) {
      throw Error('无效的总账日期或说明')
    }
  }
  for(const plan of data.salaryPlans) {
    if(!budgets.has(plan.id)) throw Error('工资方案缺少对应账期')
    validateSalary(plan)
  }
  for(const b of data.budgets) {
    summarize(b,data)
    for(const section of Object.keys(sections)) sectionTotal(b,section,data)
    fixedPlanSummary(b,data)
  }
  return data
}
