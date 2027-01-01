import data from '../../content/catalog.json'

/** Only immutable definitions go to both sides. World and actor internals are NOT view packets. */
export const C = data
export const P = data.values
export const HZ = P.tickHz
export const DAY = P.daySec * HZ
export const MAP_VERSION = 1
export const FORMAT = 2
export const VIEW_HEIGHT = 16
export const TILT = 48 * Math.PI / 180
export const SCALE_Z = Math.sin(TILT)
// Foot projects to 57.375% height. Listening and the world camera use this same optical centre.
export const LIFT = 1.18
export type Size = keyof typeof C.sizes
export type Person = keyof typeof C.people
export type Species = keyof typeof C.enemies
export type Item = keyof typeof C.items
export type Gear = keyof typeof C.wear
export type Slot = keyof typeof C.slots
export type Recipe = keyof typeof C.recipes
export type Intent = keyof typeof C.intents
export type Position = { x:number; z:number }
export type Vec = Position
export type Faction = 'camp'|'east'|'traveller'
export type Policy = 'guard'|'forage'|'roam'
export const slots:Slot[] = ['mainHand','offHand','head','body','feet','back','waist']
export const policies:Record<Policy,string> = { guard:'守营', forage:'觅食', roam:'探索' }
export const isKey = <T extends object>(o:T, s:unknown): s is keyof T => typeof s === 'string' && Object.hasOwn(o,s)
export const keys = <T extends object>(o:T) => Object.keys(o) as (keyof T & string)[]
export const items = keys(C.items)
export const recipes = keys(C.recipes)
export const species = keys(C.enemies)
export const people = keys(C.people)
export const clamp = (v:number,lo=0,hi=100)=>Math.min(hi, Math.max(lo,v))
export const at = (x:number,z:number):Position=>({x,z})
export const pos = (p:Position):Position=>at(p.x,p.z)
export const dist2 = (a:Position,b:Position)=>(a.x-b.x)**2+(a.z-b.z)**2
export const dist = (a:Position,b:Position)=>Math.sqrt(dist2(a,b))
export const dir = (a:Position,b:Position)=>unit(b.x-a.x,b.z-a.z)
export function unit(x:number,z:number):Vec {
  const d=Math.sqrt(x*x+z*z)
  return d>1e-8 ? at(x/d,z/d) : at(0,0)
}
export const origin = at(0,0)
export const north = at(0,-12)
export const highBend = at(-Math.sqrt(45),-6)
export const lamp = at(-1.65,0)
export const box = at(1.2,0)
export const rope = at(7,1)
export const well = at(-5.5,3.6)
export const pier = at(3.7,1.2)
export const east = at(39,-5)
export const bagName = (i:number)=>String(i+1).padStart(2,'0')
export const mmss = (sec:number)=>{
  sec=Math.floor(Math.max(0,sec))
  return String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0')
}
export function calendar(t:number){
  const day=Math.floor(t/DAY)+1, seq=(day-1)%28+1, local=t%DAY
  const season=C.seasons[Math.floor((seq-1)/7)]
  const night=(season.day+season.dusk)*HZ, warning=night-P.warnLead*HZ, flood=night-P.floodLead*HZ
  const phase=local>=night?'夜雾':local>=season.day*HZ?'暮光':'白昼'
  return {day,seq,round:Math.ceil(day/28),season,local,night,warning,flood,phase,
    dark:local>=night,closed:local>=flood,foam:local>=warning && local<flood,
    rain:season.id==='aut' && (local<125*HZ || (local>=205*HZ && local<320*HZ)),
    sun:season.id==='sum' && Math.abs(local/HZ-season.day/2)<60}
}
export type Time = ReturnType<typeof calendar>
/** One per durable tool. Fresh stacks retain individual expiry ticks, earliest first. */
export type Stack = { id:Item; n:number; uid:string; uses?:number; fuel?:number; water?:boolean; light?:boolean; wet?:boolean; spoiled?:boolean; fresh?:number[] }
export type Cell = Stack|null
export type Pack = {
  rev:number; bag:Cell[]; gear:Record<Slot,Cell>; dry:number; wet:number
}
export type Box = { id:string; name:string; rev:number; bag:Cell[]; faction:Faction } & Position
export type Deposit = Position & { key:string; item:Item; count:number; cap:number; next:number; name:string; place?:string; planted?:boolean }
export type StationType = 'pot'|'bench'|'rack'|'chime'|'bed'|'bridge'|'beacon'|'tent'|'pillar'|'shelter'
export type Station = Position & { key:string; kind:StationType; fixed?:boolean; built?:Faction; water?:boolean; dry?:number[]; owner?:string; ringUntil?:number }
/** Only built stations return materials: each input rounds down separately. */
export function refunds(q:Station){
  if(!q.built||!isKey(C.recipes,q.kind))return []
  return C.recipes[q.kind].inputs.map(v=>({id:v.id as Item,n:Math.floor(v.n/2)})).filter(v=>v.n>0)
}
export type Mark = Position & {id:string; name:string; kind:'camp'|'forest'|'well'|'salt'|'light'|'village'|'cove'|'hill'|'beach'|'gate'|'grove' }
export type Drop = Position & {key:string; stack:Stack}
export type Lease = {id:string; owner:string; order:number; n:number; until:number; renewed:number; changed:number }
export type Aim = { outline?:Position[]; tied?:boolean; duration?:number; at:number; p:Position; d:Vec; range:number; angle:number; width:number; shape:'扇形'|'直道'|'圆形' }
export type Job = {
  kind:'harvest'|'craft'|'unload'|'rescue'|'repair'|'salvage'|'carry'|'strike'
  start:number; end:number; p:Position; target:string; before:number
  order?:number; item?:Item; aim?:Aim; location?:Position; reserved?:string[]; held?:boolean
}
export type Mode = 'wait'|'go'|'work'|'deliver'|'escape'|'watch'|'rescue'|'follow'|'home'|'patrol'|'eat'|'supply'|'defend'|'seek'
export type Thought = {mode:Mode; goal?:Position; target?:string; path:Position[]; next:number; score:number; label:string; reason?:string}
export type Human = Position & {
  id:string; base:Person; name:string; home:Position; role:string; side:Faction; fitness:number; mind:number
  darkSince:number|null; nextDarkHit:number|null; warnedFor:number|null; stride?:number; contact?:number; impact?:boolean; risen?:number
  hp:number; stamina:number; food:number; cold:number; mist:number; wet:boolean; wetTicks:number; warmTicks:number
  shadeTicks:number; heatTicks:number; hot:boolean; hungerTicks:number; coldTicks:number; mistTicks:number; labor:number
  rest:number; dashUntil:number; dashLeft:number; dashDir:Vec; rootedUntil:number; recovery:number; hit:number; harm:string
  down:number|null; dead:boolean; facing:Vec; moving:boolean; running:boolean; pack:Pack; action:Job|null
  mindState:Thought; trust:number; loyalty:number; memories:{id:string; note:string; at:number}[]
  fightUntil:number; surrendered:boolean; duty:string; dutyUntil:number; order:number|null; rescue:string
  cooldown:number; settling?:number; talkUntil?:number; aidConsent:number; aidTarget?:string; baseRole?:string
}
export type Beast = Position & {
  key:string; kind:Species; nest:Position; hp:number; active:boolean; spawnDay:number; generation:number
  facing:Vec; moving:boolean; hit:number; target:string; lost:number; recovering:number; wind:Aim|null; bites:number; retreat:boolean
}
export type Fauna = Position & {key:string; home:Position; facing:Vec; moving:boolean; flee:number; nextDrop:number}
export type Speech = {no:number; speaker:string; name:string; tick:number; text:string; kind:'self'|'npc'|'info'|'alert'|'good'}
export type Language='2B'|'4B'
export type LanguageStatus='unavailable'|'starting'|'ready'
export type LanguageInfo={name:Language;status:LanguageStatus;busy?:boolean;draft?:string}
export type Draft = {
  purpose?:'WOOD'|'FOOD'|'KEEP'; intent:Intent; who:string; n:number; item?:Item; goal?:string; route?:'safe'|'low'; deadline?:'dusk'|'dawn'
  code?:string; dismiss?:boolean; raw:string; ambiguous?:string; offer?:Item; offerN?:number
}
export type Proposal = {by:string; until:number; draft:Draft; version:string; code?:string}
export type Order = {
  id:number; rev:number; at:number; actor:string; request:Draft; due:number; target:string; goal:Position
  wanted:number; cargo:number; received:number; retry:number; eta:number; phase:'going'|'working'|'returning'|'unloading'|'avoiding'|'hold'
  stops?:{key:string;n:number}[]
  fuelSource?:string; wake?:number; brokenAt?:number; watchFrom?:number; blocked?:string; deliveredFood?:number; deliveries:number; last:number; promised:string; saved?:'going'|'working'|'returning'; publicHint?:string
}
export type Journal = {id:number; who:string; at:number; done:number; wanted:number; reason:string}
export type Region = {ver:number; size:Size; seed:string; rle:string; hash:string; marks:Mark[]}
export type Event = {seq:number; tick:number; type:string; who:string; info:string}
export type World = {
  schema:number; config:string; branch:string; region:Region; t:number; tutorial:boolean; seq:number; serial:number; nextOrder:number
  humans:Human[]; beasts:Beast[]; fauna:Fauna[]; nodes:Deposit[]; crates:Box[]; structures:Station[]; ground:Drop[]
  chat:Speech[]; diary:Event[]; locks:Lease[]; offers:Proposal[]; orders:Order[]; history:Journal[]
  receipts:string[]; explored:number[]; known:string[]; fuel:number; lanternStreak:boolean; goodNights:number; signal:number; diedAt:number|null
  ropeHits:number; bait:(Position & {key:string;until:number})[]; auto:boolean; strategy:Policy; lastNight:string; tutorialDone:string[]
  outpost:{short:number;refused:boolean;knows:boolean;raid:number;warned:number;guest:boolean;guestSafe:boolean;promised:boolean;hired:boolean}
}
export type Create = {size:Size;seed:string;tutorial:boolean}
export const gearVerbs = ['equip','unequip','drop','eat','heal','stow','withdraw','pour','refuel','toggle','bait','give','put','take','hang','collect','pluck','fuel','repair','salvage','rescue','aid','feed','bridge','rest','chime','sow','plant','empty','water','use','swap','confirm'] as const
export type Verb = typeof gearVerbs[number]
/** Commands have no actor id: there is exactly one human under manual control. */
export type Input =
 | {k:'move'; x:number; z:number; sprint:boolean}
 | {k:'chat'; text:string}
 | {k:'attack'; x:number; z:number; confirm?:string}
 | {k:'dash'} | {k:'stop'} | {k:'cancel'} | {k:'hold'; value:boolean}
 | {k:'control'; policy?:Policy; enabled?:boolean}
 | {k:'use'; key:string; verb:Verb; idx?:number; slot?:Slot; n?:number; rev?:number; selfRev?:number; uid?:string; to?:number; source?:'box'|'self'}
 | {k:'craft'; id:Recipe}
 | {k:'walkTo'; resource?:string; x:number; z:number}
export type SaveMeta = {ready:boolean;dawn:boolean;problem?:string;dead?:boolean;day?:number;seed?:string;size?:Size;branch?:string;tick?:number;recovered?:boolean}
export type Request =
 | {k:'enter'; init:Create}
 | {k:'resume'; branch?:string}|{k:'retry';branch?:string}|{k:'save'}|{k:'menu'}|{k:'boot'}
 | {k:'viewport'; ratio:number}
 | {k:'mode'; paused:boolean; chatting:boolean; blurred:boolean; browsing?:boolean}
 | {k:'input'; seq:number; session:string; data:Input}
export type PublicActor=Position & {
  id:string; base:Person; name:string; role:string; side:Faction; down:boolean; hostile:boolean; moving:boolean; running:boolean
  facing:Vec; pose:string; progress:number; gear:Partial<Record<Slot,Item>>; carries:number; wet:boolean; full:boolean; torch:boolean; oil:boolean
  stride?:number; contact?:number; impact?:boolean; downAt?:number; risen?:number; hit:number; rescueLeft?:number; hpPct?:number; attack?:Aim; surrendered?:boolean
}
export type Target = Position & { key:string; label:string; sub:string; verb:Verb; title:string; type:'resource'|'crate'|'light'|'npc'|'wild'|'drop'|'station'|'rescue'|'rope'; score:number; allowed:boolean }
export type CraftInfo = { id:Recipe; reason:string; counts:number[]; station:string }
export type Frame = {
  lightZones:(Position&{radius:number})[]; exposed:boolean; incoming:number; observedAt?:number
  t:number; session:string; seq:number; paused:boolean; auto:boolean; policy:Policy; me:Human; actors:PublicActor[]
  threats:Beast[]; fauna:Fauna[]; resources:Deposit[]; boxes:Box[]; stations:Station[]; drops:Drop[]; bait:World['bait']; visible:string[]
  targets:Target[]; craft:CraftInfo[]; chat:Speech[]; confirmation?:string; known:string[]; explored:number[]; fuel:number; chestWood:number|null;hopper?:{free:number;rev:number}
  night:string; nights:number; diedAt:number|null; signal:number; beacons:number; relit:string[]; ropeHits:number; notices:string[]
  tutorial:boolean; tutorialDone:string[]; historyCount:number; guide:string; assistant?:LanguageInfo; opened?:string; saved?:string; alarm?:number; stats?:{wood:number;food:number}
}
export type Packet =
 | {event:'language'; info:LanguageInfo}
 | {event:'welcome'; save:SaveMeta; earlier?:SaveMeta[]}
 | {event:'start'; region:Region; frame:Frame}
 | {event:'frame'; frame:Frame}
 | {event:'alert'; message:string; fatal?:boolean}
 | {event:'saved'; text:string}
