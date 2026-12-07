import {cycle,shift,summarize} from './ledger.mjs'
import {detailsTotal} from './salary.mjs'

export function statistics(data,day,months,category) {
  const current=cycle(day)
  const budgets=new Map(data.budgets.map(b=>[b.startDate,b]))
  const plans=new Map(data.salaryPlans.map(plan=>[plan.id,plan]))
  let cumulative=0
  const rows=Array.from({length:months},(_,index)=>{
    const start=shift(current,index-months+1)
    const b=budgets.get(start)
    const isCurrent=start===current
    if(!b) return {start,isCurrent}
    const totals=summarize(b,data)
    const actual=isCurrent?totals.expenses.filter(row=>row.date<=day):totals.expenses
    const spending=actual.reduce((total,row)=>total+row.amount,0)
    const categoryAmount=actual.filter(row=>row.category===category).reduce((total,row)=>total+row.amount,0)
    const plan=plans.get(b.id)
    const savings=plan?detailsTotal(plan.savings):undefined
    if(!isCurrent&&savings!==undefined) cumulative+=savings
    return {start,isCurrent,budget:b.totalAmount,spending,categoryAmount,savings,
      cumulative:!isCurrent&&savings!==undefined?cumulative:undefined}
  })
  const ended=rows.filter(row=>!row.isCurrent&&row.budget!==undefined)
  const planned=ended.filter(row=>row.savings!==undefined)
  const average=(list,key)=>list.length?list.reduce((total,row)=>total+row[key],0)/list.length:null
  return {rows,livingAverage:average(ended,'spending'),categoryAverage:average(ended,'categoryAmount'),
    success:ended.length?ended.filter(row=>row.spending<=row.budget).length/ended.length*100:null,
    difference:ended.length?ended.reduce((total,row)=>total+row.budget-row.spending,0):null,
    savingsTotal:planned.length?cumulative:null,savingsAverage:average(planned,'savings'),
    currentSavings:rows.at(-1)?.savings}
}

// Break the stroke at unrecorded periods instead of drawing them as zero.
export function chartSegments(points) {
  return points.reduce((runs,point)=>{
    if(point===null) return runs.at(-1)?.length?[...runs,[]]:runs
    runs.at(-1).push(point)
    return runs
  },[[]]).filter(run=>run.length)
}
