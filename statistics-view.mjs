import {categories,yen} from './ledger.mjs'
import {statistics,chartSegments} from './statistics.mjs'

const month=row=>Number(row.start.slice(5,7))+'月'
const categoryName=name=>name==='家居'?'日用品':name
const money=value=>value==null?'无数据':yen(Math.round(value))
const facts=entries=>'<dl class="budget-facts">'+entries.map(([label,value])=>
  `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')+'</dl>'
const card=(title,content)=>`<section class="panel stats-card"><h2>${title}</h2>${content}</section>`
const graphEmpty='<p class="empty">此范围暂无有效数据</p>'
const width=600
const gutter=24
const baseline=130
function graph(rows,values,label,draw) {
  if(values.every(value=>value===undefined)) return graphEmpty
  const maximum=Math.max(1,...values.filter(value=>value!==undefined))
  const spacing=(width-2*gutter)/rows.length
  const x=index=>gutter+spacing*(index+.5)
  const y=value=>baseline-value/maximum*105
  return `<svg class="stats-chart" viewBox="0 0 600 160" role="img" aria-label="${label}">
    <path class="chart-axis" d="M24 130H576"/>${draw(x,y,spacing)}
    ${rows.map((row,i)=>`<text x="${x(i)}" y="153" text-anchor="middle">${month(row)}${row.isCurrent?'*':''}</text>`).join('')}</svg>`
}
function bars(rows) {
  return graph(rows,rows.flatMap(row=>[row.budget,row.spending]),'各账期预算和实际生活费对比', (x,y,spacing)=>{
    const bar=Math.min(20,spacing*.32)
    return rows.map((row,i)=>row.budget===undefined?'':`
      <g><title>${row.start} 预算 ${money(row.budget)}，实际 ${money(row.spending)}</title>
      <rect class="chart-budget" x="${x(i)-bar-1}" y="${y(row.budget)}" width="${bar}" height="${baseline-y(row.budget)}" rx="2"/>
      <rect class="${row.spending>row.budget?'chart-over':'chart-spent'}" x="${x(i)+1}" y="${y(row.spending)}" width="${bar}" height="${baseline-y(row.spending)}" rx="2"/></g>`).join('')
  })
}
function line(rows,key,label) {
  return graph(rows,rows.map(row=>row[key]),label,(x,y)=>{
    const points=rows.map((row,i)=>row[key]===undefined?null:[x(i),y(row[key])])
    return chartSegments(points).map(run=>`<polyline class="chart-line" points="${run.map(point=>point.join(',')).join(' ')}"/>`).join('')+
      points.map((point,i)=>point?`<circle class="chart-dot" cx="${point[0]}" cy="${point[1]}" r="4"><title>${rows[i].start} ${money(rows[i][key])}</title></circle>`:'').join('')
  })
}
export function statisticsPage(data,day,months,category) {
  const stats=statistics(data,day,months,category)
  const ended=stats.rows.filter(row=>!row.isCurrent)
  const rows=stats.rows.filter(row=>!row.isCurrent||row.budget!==undefined)
  return `<h1>统计</h1>
  <label class="stats-range">统计范围<select name="stats-range">${[3,6,12].map(n=>`<option value="${n}" ${n===months?'selected':''}>近 ${n} 个月</option>`).join('')}</select></label>
  ${card('生活成本趋势',facts([['已结束账期平均生活费',money(stats.livingAverage)]])+
    bars(rows)+(rows.some(row=>row.budget!==undefined)?`<p class="muted">浅色为预算，绿色为实际，红色为超支。${rows.some(row=>row.isCurrent)?' * 本期进行中':''}</p>
    <table class="stats-table"><thead><tr><th scope="col">账期开始</th><th scope="col">预算</th><th scope="col">实际</th></tr></thead><tbody>${rows.filter(row=>row.budget!==undefined).map(row=>`<tr><th scope="row">${row.start}${row.isCurrent?'（本期）':''}</th><td>${money(row.budget)}</td><td class="${row.spending>row.budget?'actual-overrun':''}">${money(row.spending)}${row.spending>row.budget?'（超支）':''}</td></tr>`).join('')}</tbody></table>`:''))}
  ${card('消费习惯变化',`<label>消费分类<select name="stats-category">${categories.map(name=>`<option value="${name}" ${category===name?'selected':''}>${categoryName(name)}</option>`).join('')}</select></label>`+
    facts([['已结束账期平均月支出',money(stats.categoryAverage)]])+line(rows,'categoryAmount',categoryName(category)+'跨账期支出')+
    (rows.some(row=>row.isCurrent)?'<p class="muted">* 本期进行中</p>':''))}
  ${card('预算执行记录',facts([['预算达成率',stats.success===null?'无数据':stats.success.toFixed(1)+'%'],['累计预算结余',money(stats.difference)]])+
    `<ul class="budget-history">${stats.rows.map(row=>{
      const state=row.isCurrent&&row.budget!==undefined?'current':row.budget===undefined?'missing':row.spending>row.budget?'over':'met'
      const label={current:'本期进行中',missing:'无数据',over:'超支',met:'未超支'}[state]
      return `<li class="budget-${state}"><span>${row.start.slice(0,7)}</span><strong>${{current:'本期',missing:'—',over:'✕',met:'✓'}[state]}</strong><small>${label}</small></li>`
    }).join('')}</ul>`)}
  ${card('储蓄计划',facts([['已结束账期累计计划储蓄',money(stats.savingsTotal)],['平均每月计划储蓄',money(stats.savingsAverage)],['本期已确认计划储蓄',money(stats.currentSavings)]])+
    line(ended.slice(Math.max(0,ended.findIndex(row=>row.cumulative!==undefined))),'cumulative','已结束账期累计计划现金储蓄')+'<p class="muted">按已确认的现金储蓄计划统计。</p>')}`
}
