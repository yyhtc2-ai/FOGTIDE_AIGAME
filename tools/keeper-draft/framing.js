// Left, right and top margins cover both the actor and the props throughout the performance.
const limits={
  chop:[-94,155],break:[-94,155],pick:[-92,122],bucket:[-94,124],craft:[-99,94],repair:[-98,165],salvage:[-98,150],
  spear:[-106,228],hammer:[-104,169],down:[-94,197],rise:[-94,197],gear:[-98,151],bait:[-95,175],
  drop:[-90,121],pot:[-93,145],store:[-89,134],rack:[-98,158],sow:[-93,123],rest:[-102,170],torch:[-100,98],fire:[-93,141],
  unload:[-94,136],rescue:[-94,116]
}
export function frame(id){
  const [left,right]=limits[id]||[-107,95]
  return {left,right,top:['chop','break','hammer','gear','rest'].includes(id)?201:185,bottom:38}
}
