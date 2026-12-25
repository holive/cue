// Independent reference calculations. These go to the reviewer only.
// Meeting text can contain the wrong number itself, so never infer truth from a
// keyword or grant credit just because the correct number appears somewhere.
export function check(id){
  switch(id){
    case 'workers': return {minutesToEmpty:600/(100-90)};
    case 'capacity': return {weeksToEmpty:30/(15-12)};
    case 'trend': return {errorCountRatio:20*0.01/0.10};
    case 'disk': return {minutesAtCurrentRate:60*30/60};
    case 'availability': return {downtimeMinutesIfIncluded:30*24*60/1000};
    case 'parallel': return {minimumDays:4*1};
    case 'span': return {minimumDays:2+1};
    case 'leave': return {workingDays:10/.5};
    case 'load': return {callsPerSecond:120*2,excess:120*2-150};
    case 'insert': {
      const orders=[];
      const prechecks=[1,1].map(key=>!orders.includes(key));
      for(const allowed of prechecks)if(allowed)orders.push(1);
      return {prechecks,rowsWithoutConstraint:orders.length,uniqueKeys:new Set(orders).size};
    }
    case 'handoff': {
      const before={help:1,wait:15},after={help:0,wait:20};
      return {counterexample:{before,after,improved:after.wait<before.wait}};
    }
  }
}
