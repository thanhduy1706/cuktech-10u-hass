// Visual watt bands only: these do not identify a charging protocol.
export const MOTION_THRESHOLDS = [15,45,90];
export function chargingMotion({fresh,supplying,power},previous=0){
  if(!fresh||supplying!==true||!Number.isFinite(power)||power<=0)return {tier:0,duration:0};
  let tier=1+MOTION_THRESHOLDS.filter(t=>power>=t).length;
  // Initial/reconnected readings classify directly. Schmitt bands suppress boundary chatter.
  if(previous>=1&&previous<=4){
    tier=previous;
    while(tier<4&&power>=MOTION_THRESHOLDS[tier-1]+2)tier++;
    while(tier>1&&power<MOTION_THRESHOLDS[tier-2]-2)tier--;
  }
  return {tier,duration:[0,2800,1900,1250,850][tier]};
}