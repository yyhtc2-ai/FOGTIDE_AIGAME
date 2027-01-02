// All recipes use the 19 pre-existing project samples in the first review.
// Durations and offsets are seconds, gain is linear. Original PCM is never overwritten.
export const recipes=[]
let group
function use(id,rate,gain,length,headline,before,change,check,priority=1){
  recipes.push({id,rate,gain,length,headline,before,change,check,priority,group})
}
group='角色拟音'
use('chop',1,1,.235,'用接触点决定木击节奏','原先由独立的计时器发出木击声。','保留斧刃触木的起音，缩短末端。每次落刃只用这一条，木束落入箱子时将它放低、放轻。','听第一声是否贴近刃口。中断后没有未完成的木击。',2)
use('step',1,.94,.165,'一步对应一次承重','行走与奔跑使用相同的起音和尾音。','行走时左右脚轻微变调。奔跑压低音高、增重并截短尾部。干泥与布料触地也从这里截取。','慢放检查触地与响声，腾空段不响。')
use('wet',.93,1,.19,'保留湿声的颗粒感','原片只在第一层起始频率上区分干湿。','把湿脚步稍微拉长。打水、交水和加油复用同源的柔和尾声，单独调整速度和起音。','切换干湿后能听出区别，无需为每种容器增加样本。')
use('strike',1.36,.91,.136,'同一段风声，按武器分轻重','原来的挥击声缺少武器差别。','潮叉突刺用短、快的扫频。碎岩锤压低音高并延长，投饵只保留一小截。','落空只剩风声。未持武器时，试操作区的攻击键无效。',2)
use('impact',1,.96,.16,'撞击先到，再听到目标回应','命中、敌兽受击和耐久提示原本挤在一起。','锤击用偏低的撞击，潮叉保留脆响。取消耐久递减的背包音，让目标回应晚 0.10 秒且更轻。','在命中和落空之间切换，只有命中才有撞击。',2)
use('hurt',1,.9,.27,'受伤主音保持干净','受击与潮噬可能在同一拍叠加。','保留短促主体，缩短常规拖尾。倒地另在膝和肩落地时复用轻量脚步。','普通受击一声即可确认。倒地后保持静默。')
use('pack',1.13,.79,.23,'按动作选用不同段落','常规物品变动触发的整段音效承担过多含义。','只在收纳时保留双层起音。编绳、包扎与松带使用短片段和不同速度。武器耐久变化不再发声。','同一次动作结算不同时出现背包和手札两次确认。',2)
group='灯火与环境'
use('ignite',1.42,.87,.39,'收短复燃的尾声','旧复燃样本接近一秒，容易与物品提示重叠。','加快已有的升频火噪，末端淡出。添柴回放中只保留这次复燃和之后两次火星。','复燃开始前没有背包提示，结束后火星清楚。')
use('spark',1,.87,.113,'给火星之间留出间隔','旧样本中曾有两次火星只相隔 0.05 秒。','复用同一颗火星，更换播放速度。添柴示例中两次火星相隔 0.70 秒。','连续小响不会盖过复燃或脚步。')
use('warning',1,.31,.75,'保留左右顺序，降低预警峰值','旧预告固定样本的峰值比命中高约 8.1 dB。','保持左右两段约 0.24 秒的间隔，把增益降到原始的 31%。可在下方核对两种采样率共 64 组的峰值关系。','预告峰值低于命中，仍能分清两段方向。峰值不等同于感知响度。',2)
use('dark',1,.61,.208,'保留潮噬的下坠感','原有下行的低频可能压住普通受伤声。','不改变音高，压低主音。保留下滑的起止轮廓，避免尾部占用下一拍。','切到原声和优化声，注意下坠仍然完整。')
use('dusk',1,1,0,'保留入暮的双层音色','原声两条窄带的层次清晰。','直接沿用原样本。优先降低同时响起的昼夜交替声，避免为了区分而另加一层。','切换前后样本一致。')
use('phase',1,.69,1.03,'给入暮和动作让出位置','原通用交替声的尾部超过 1.5 秒。','使用原气流，降低电平并在一秒左右收尾。','气流仍有方向性，尾部柔和。')
use('chime',1,1,0,'保留辨识度高的单次铃响','原风信铃与手札提示在音色和长度上已有差别。','保留完整的窄带尾声，不为界面重复使用这一辨识度高的信号。','前后切换一致，尾音没有硬切。')
group='战斗反馈'
use('wounded',1.03,.52,.188,'把目标回应放到撞击之后','命中和目标受伤在相同时间触发，目标回应的峰值更高。','使用原始样本，减轻音量并缩短。命中回放中推迟两步，突出第一声撞击。','两层能够分辨，落空没有敌兽回应。')
use('windup',1,1,0,'普通蓄力仍用单次下滑','原样本与三拍的沉钟兽提示有明显差别。','沿用原节奏和音色。这里只对照声音，不生成敌兽或其他角色。','前后切换一致，能听清一个完整的蓄力起音。')
use('bell',1,.9,.99,'保留三拍，收短最后的尾音','沉钟兽的三个低频起音相隔 0.31 秒。','保留三拍位置并略微降低音量，在最后一拍完成后提前收尾。','听得到三次独立起音，不会听成普通蓄力。')
group='界面反馈'
use('tap',1,1,0,'原按键声也能表现小物件','原有双层轻响有清楚的瞬态。','按键本身原样保留。另在进食、灯扣和诱饵落地时选用短片段，分别调整速度、音量。','主界面样本保持原貌，动作片段不会被误听为连续点击。')
use('message',1,.78,.075,'减少重复确认','采集或物品结算时常伴随手札轻响。','将这段声音留给独立的信息提示。已有明确接触声的场景无需再播放。','在避雨篷听到一次短提示，常规物品结算时不再重复。')

const byId=Object.fromEntries(recipes.map(r=>[r.id,r]))
export function cue(key,step=0,label='',rate,gain,length,offset=0){
  const s=byId[key]
  if(!s)throw Error(key)
  return {key,step,label,rate:rate??s.rate,gain:gain??s.gain,length:length??s.length,offset}
}
export function footsteps(events,run=false){
  return events.filter(e=>['step','wet'].includes(e.key)).map(({key,step},i)=>{
    const r=byId[key]
    return cue(key,step,'落脚',r.rate*(run?.88:1)*(i%2?.971:1.026),r.gain*(run?1.5:1)*(i%2?.92:1),run?.128:r.length)
  })
}
export function makeMix(id,events,miss=false){
  const fx=cue
  const bag=(step,label='收纳',speed=1.13,vol=.79,span=.21,skip=0)=>fx('pack',step,label,speed,vol,span,skip)
  const cloth=(s,title)=>bag(s,title,.84,.52,.117,.018)
  const tap=(step,label,speed=1.1,gain=.83)=>fx('tap',step,label,speed,gain,.093)
  const thud=(s,label,rate=.73,gain=1.22)=>fx('step',s,label,rate,gain,.159)
  const water=(s,label,rate=.73,gain=1.25)=>fx('wet',s,label,rate,gain,.212)
  switch(id){
    case 'idle':return []
    case 'walk':case 'run':return footsteps(events,id==='run')
    case 'chop':case 'break':return [...(id==='chop'?[15,45,75,105]:[15,45]).map((s,i)=>fx('chop',s,'落刃',[1,1.038,.98,.955][i],[1,.95,.99,1.04][i])),...footsteps(events)]
    case 'pick':return [thud(28,'拔根',1.34),bag(41,'收菜',1.45,.45,.108)]
    case 'bucket':return [water(20,'入水',1.06,.91),water(26,'提桶',.72)]
    case 'craft':return [cloth(16,'绕绳'),bag(30,'绷紧',1.37,.71,.15)]
    case 'repair':return [cloth(27,'绳结'),bag(45,'拉绳',.69,.76,.32),tap(61,'卡紧',.9)]
    case 'salvage':return [fx('chop',17,'撬松',1.53,.53,.105),bag(41,'收起')]
    case 'spear':case 'hammer':{
      const heavy=id==='hammer',t=heavy?10:5
      const swing=fx('strike',heavy?5:2,'挥击',heavy?.81:1.36,heavy?1.03:.91,heavy?.255:.136)
      return miss?[swing]:[swing,fx('impact',t,'命中',heavy?.75:1,.96,heavy?.194:.16),fx('wounded',t+2,'目标回应')]
    }
    case 'hurt':return [fx('hurt',7,'受击')]
    case 'down':return [fx('hurt',7,'受击'),thud(13,'膝落地',.77,.84),thud(20,'肩落地',.61,1.41)]
    case 'rise':return [thud(4,'撑地',.93,.6),thud(12,'踏实',.88,.9)]
    case 'gear':return [bag(7,'接柄',1.33,.85,.137),bag(24,'收起',.82,.72,.22)]
    case 'eat':return [tap(7,'轻咬',1.51,1.06)]
    case 'heal':return [cloth(7,'按住'),bag(15,'缠紧',1.35,.56,.13)]
    case 'bait':return [fx('strike',6,'甩腕',1.67,.42,.106),tap(17,'落地',.76,1.07)]
    case 'drop':return [thud(11,'落地',1.31,.82),bag(25,'拾起',1.25,.62,.175)]
    case 'store':case 'unload':return [fx('chop',id==='store'?10:13,'木束落下',.77,.58,.199)]
    case 'pot':return [fx('wet',8,'入锅',.58,1.5,.254,.018)]
    case 'sow':return [thud(14,'压土',.92,1.22)]
    case 'rack':return [bag(7,'挂上',1.3,.79,.162),bag(25,'取回',.85,.84,.221)]
    case 'rest':return [fx('message',8,'遮风')]
    case 'torch':return [fx('spark',6,'举火',1.1,1.65,.11),...footsteps(events),bag(35,'收起',.83,.52,.18)]
    case 'lantern':return [water(6,'加油',1.44,.89),tap(21,'关闭',.73),tap(37,'开启',1.38),fx('spark',39,'亮灯',1.15,.83)]
    case 'fire':return [fx('ignite',7,'复燃'),fx('spark',19,'火星'),fx('spark',33,'余火',.86,.77)]
    case 'rescue':return [cloth(8,'压布'),bag(16,'收紧',1.35,.61,.146)]
  }
  throw Error(id)
}
