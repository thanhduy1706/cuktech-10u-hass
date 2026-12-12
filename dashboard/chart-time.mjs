// Presentation only; source timestamps and history domains remain unchanged.
const formatter=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Ho_Chi_Minh',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
export function localStamp(t,{date=true,seconds=false}={}){
 const parts=Object.fromEntries(formatter.formatToParts(new Date(t)).map(p=>[p.type,p.value]));
 return `${date?`${parts.day}/${parts.month}/${parts.year} `:''}${parts.hour}:${parts.minute}${seconds?`:${parts.second}`:''}`;
}
