"""Build the release content from the reviewed workbook and combat JSON; no Excel install needed."""
from __future__ import annotations
from pathlib import Path
import argparse, hashlib, json, re, zipfile, sys, math
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
SHEETS = {"季节":4, "调参":16, "幸存者":13, "配方":24, "聊天意图":16, "地图档位":3, "怪物":9, "资源":24, "栏位":17, "纸娃娃":10, "生存参数":79, "物品规格":47}
def check(ok, message):
    if not ok: raise ValueError(message)

def read_book(filename):
    """Map worksheets by relationship, not ordinal. Only read the rows defining runtime data."""
    with zipfile.ZipFile(filename) as z:
        def xml(name):
            return ET.fromstring(z.read(name))
        def text(n):
            return ''.join(a.text or '' for a in n.findall('.//{*}t'))
        ss = [text(e) for e in xml('xl/sharedStrings.xml').findall('{*}si')] if 'xl/sharedStrings.xml' in z.namelist() else []
        rels = {r.get('Id'):r.get('Target') for r in xml('xl/_rels/workbook.xml.rels')}
        raw,links = {},[]
        for sh in xml('xl/workbook.xml').findall('{*}sheets/{*}sheet'):
            key = sh.get('name')
            if key not in SHEETS: continue
            dest = rels[next(v for k,v in sh.attrib.items() if k.endswith('}id'))]
            content = xml(dest.lstrip('/') if dest.startswith('/') else 'xl/'+dest)
            cells = raw[key] = {}
            for c in content.findall('{*}sheetData/{*}row/{*}c'):
                ref, typ, v = c.get('r'), c.get('t'), c.findtext('{*}v')
                f = c.findtext('{*}f')
                if typ == 's': v = ss[int(v)]
                elif typ == 'inlineStr': v = text(c)
                elif typ == 'e': raise ValueError(f"{key}!{ref}: {v}")
                elif v not in (None,'') and typ not in ('str','b'):
                    v = float(v)
                    if v.is_integer(): v = int(v)
                cells[ref] = v
                if f and key in ('生存参数','物品规格'):
                    link = re.fullmatch(r"'?([^'!]+)'?!(\$?[A-Z]+\$?\d+)",f)
                    check(link, f"Unknown runtime formula {key}!{ref}: {f}")
                    links.append((key,ref,link[1],link[2].replace('$','')))
        for dst,dr,src,sr in links:
            v = raw[src][sr]
            check(raw[dst][dr] in (None,'',v),f"Recalculate stale formula: {dst}!{dr}")
            raw[dst][dr]=v
        data={}
        for k,n in SHEETS.items():
            row=raw[k]
            check(row['B7'].endswith('ID'),f"{k} ID header changed")
            cols = [chr(c) for c in range(66,82) if row.get(chr(c)+'7')]
            records = [[row.get(c+str(i)) for c in cols] for i in range(8,600)
                       if row.get('B'+str(i)) and re.fullmatch(r'[a-zA-Z]\w*(?:\[\d+\])?', str(row.get('B'+str(i))))]
            ids=[r[0] for r in records]
            check(len(records)==n and len(set(ids))==n, f"{k}: expected {n} unique rows, got {ids}")
            data[k]=records
        return data

def compile_content(book, fight):
    v=read_book(book)
    combat=json.loads(fight.read_text('utf-8-sig'))
    out={'version':2}
    p={}
    for table in ('调参','生存参数'):
        params={}
        for k,name,unit,value,low,high,*_ in v[table]:
            if k=='reach': continue
            check(isinstance(value,(int,float)) and math.isfinite(value) and low<=value<=high,f'{table}/{k}: {value} outside [{low},{high}]')
            params[k]=value
        if table=='生存参数':p=params
        out['values' if table=='生存参数' else 'tuning']=params
    check(p['tickHz']==20==combat['worldHz'] and p['daySec']==480,"World clock mismatch")
    check(p['frameCap']==6 and p['lampMax']==160 and p['refStat']==80,'Review changes to physical capacities')
    check(0 < p['darkWarning'] < min(p['darkFirst'],p['darkPeriod']) and p['lampMax']*p['tickHz']==3200,'Invalid night timings')
    out['seasons']=[]
    for i,(k,name,start,stop,light,dusk,night,risk,tip,*_) in enumerate(v['季节']):
        check(start==1+7*i and stop==7+7*i and light+dusk+night==480 and all(x%30==0 for x in (light,dusk,night)) and light>0 and dusk>=p['warnLead'] and night>0, f'Bad date {k}')
        out['seasons'].append(dict(id=k,name=name,day=light,dusk=dusk,night=night,risk=risk,tip=tip))
    # Historic workbook rows remain importable. New journeys always have these five identities.
    cast=('keeper','cen','he','lu','yan')
    out['sizes']={}
    for k,name,size,unit,chunk,cells,across,blocks,named,extra,total,default in v['地图档位']:
        check(k in ['small','medium','large'] and unit==1 and chunk==32 and size%chunk==0 and 12==named, f'Bad map {k}')
        check((name,size,extra,default)=={'small':('小',256,0,'否'),'medium':('中',384,6,'是'),'large':('大',512,12,'否')}[k],k)
        out['sizes'][k]=dict(name=name+'型',size=size,chunk=chunk,chunks=(size//chunk)**2)
    out['people']={}
    for k,name,role,traits,stat,mind,trust,loyalty,taboo in v['幸存者']:
        check(all(0<=x<=100 for x in (stat,mind,trust or 0,loyalty or 0)),name)
        out['people'][k]=dict(name=name,role=role,traits=traits,fitness=stat,mind=mind,trust=trust,loyalty=loyalty,rule=taboo)
    out['people']={k:out['people'][k] for k in cast}
    out['people']['keeper']['rule']='守灯人。守营时优先照料灯火与伤员'
    starters = {
        'keeper': '随身带斧和潮叉，砍树迎敌两不误。',
        'cen': '手持片石斧，体能最高，五秒砍一棵树。',
        'he': '带两卷苔布和潮菜，方便疗伤、备餐。',
        'lu': '带潮叉、盐渍果和引火束，适合远行。',
        'yan': '带三份废铜和两根草绳，便于制作。'
    }
    check(set(starters) == set(cast), 'Each survivor needs a starting description')
    for k, intro in starters.items():
        out['people'][k]['intro']=intro
    for who in out['people'].values(): who.pop('rule',None)
    slots=[r[0] for r in v['栏位']]
    check(slots[:10]==['bag[%s]'%i for i in range(10)] and set(slots[10:])=={'head','body','feet','mainHand','offHand','back','waist'},'Invalid slot IDs')
    out['slots']={k:name for k,name,*_ in v['栏位'][10:]}
    names={}
    out['items']={}
    for k,name,_,bag,limit,grams,life,detail in v['物品规格']:
        check(name not in names and (not limit if bag=='否' else limit in (1,4,10) and isinstance(grams,int) and grams>0),name)
        check(not life or life>0,k)
        names[name]=k
        out['items'][k]=dict(name=name,stack=limit,grams=grams or 0,life=life or 0,detail=detail)
    out['wear']={}
    for k,name,slot,anchor,feedback,rule in v['纸娃娃']:
        check(k==names.get(name) and slot in slots[10:] and out['items'][k]['stack']==1,k)
        out['wear'][k]=dict(slot=slot,anchor=anchor,feedback=feedback,rule=rule)
    out['recipes']={}
    for k,name,station,*r in v['配方']:
        check(k==names.get(name) and r[6]>0 and r[7]>0 and station in ('手作','手持石斧','石臼锅','铆钉台'),name)
        inputs=[]
        for j in [0,2,4]:
            if not r[j]:continue
            check(r[j] in names and r[j+1]>0,f"{name}: {r[j]}")
            inputs.append({'id':names[r[j]],'n':r[j+1]})
        out['recipes'][k]=dict(station=station,inputs=inputs,seconds=r[6],amount=r[7],info=r[8])
    out['resources']={}
    for k,name,kind,where,rule,use in v['资源']:
        check(k==names.get(name),k)
        out['resources'][k]=dict(kind=kind,where=where,rule=rule,use=use)
    out['intents']={k:dict(name=name,sample=line,needs=need,done=done,fail=fail) for k,name,line,need,done,fail in v['聊天意图']}
    out['intents']['recruit']['sample']='砚九，来营地一起守灯吧。'
    monsters={m['id']:m for m in combat['monsters']}
    check(len(monsters)==8,'Enemy count')
    for k,name,team,_,hp,damage,wind,*_ in v['怪物']:
        if team=='中立':
            check(k=='sailEar', k)
            continue
        m=monsters[k]
        check([m[i] for i in ('name','hp','damage','windup')]==[name,hp,damage,wind],f"Mismatch: {k}")
        check(m['reachM']>0 and m['windup']>0 and m['recovery']>0 and m['shape'] in ('扇形','圆形','直道'),k)
        if m['shape']=='扇形': check(0<m['angleDeg']<=360,k)
        if m['shape']=='直道': check(m['widthM']>0,k)
        check(m['drop']=='无' or m['drop'].split('×')[0] in names,k)
    for a,k in zip(combat['attacks'],['fist','spear','hammer']):
        check(a['damage']==p[k+'Hit'] and a['rangeM']==p[k+'M'] and a['windup']==p[k+'Wind'] and a['recovery']==p[k+'Rest'] and a['stamina']==p['swing'] and a['durability']==p.get(k+'Uses'),k)
    check(combat['rescue']['latestStartTick']==(p['down']-p['aidTime'])*20-1,'rescue deadline')
    out['enemies']=monsters
    # The workbook remains a validated import source. Obsolete moves are not shipped.
    out['weapons']=dict(zip(['spear','hammer'],combat['attacks'][1:]))
    out['weapons']['hatchet']=dict(name='片石斧',damage=13,rangeM=1.65,angleDeg=65,windup=.3,recovery=.55,stamina=8,durability=24)
    out['values']={k:v for k,v in out['values'].items() if not k.startswith(('dash','fist'))}
    # Harvesting and regrowth use a single resource identity.
    # The gathering site in the workbook now represents living trees.
    out['items']['brush'].update(name='树木', detail='装备片石斧砍树，保留树根可再生')
    out['resources']['brush'].update(where='营地、北林和野外树木', use='持斧砍树获得干柴')
    out['resources']['bundle'].update(where='砍树',rule='每棵产 1 捆，保留树根可再生')
    out['recipes']['bundle']['info']='每砍倒一棵树得一捆干柴。按体能修正，入灯加20秒'
    # Workshop content extends the validated workbook without replacing its recipes.
    workshop=json.loads((ROOT/'content'/'workshop.json').read_text('utf8'))
    for kind in ('items','wear','recipes'):
        check(not set(workshop[kind]).intersection(out[kind]),'duplicate workshop entry')
        out[kind].update(workshop[kind])
    for key,limit in workshop['stackLimits'].items():
        check(key in out['items'] and type(limit)==int and limit>=out['items'][key]['stack']>1,key)
        out['items'][key]['stack']=limit
    for key,item in workshop['items'].items():
        check(item['name'] and item['name'] not in names and item['detail'],key)
        names[item['name']]=key
        check(type(item['stack'])==int and item['stack']>=0,key)
        check(type(item['grams'])==int and item['grams']>=0 and bool(item['grams'])==bool(item['stack']),key)
        check(type(item['life'])==int and item['life']>=0,key)
    for key,gear in workshop['wear'].items():
        check(gear['slot'] in out['slots'] and key in out['items'] and out['items'][key]['stack']==1,key)
    for key, changes in workshop['overrides'].items():
        check(key in out['recipes'] and set(changes) <= {'inputs','info','station'},key)
        out['recipes'][key].update(changes)
    for key,recipe in out['recipes'].items():
        if key!='bundle':
            recipe['seconds']=workshop['actionSeconds']
        check(key in out['items'] and recipe['amount']>0 and recipe['seconds']>0,key)
        check(recipe['station'] in ('手作','手持石斧','石臼锅','铆钉台'),key)
        # One row per ingredient before any multiplier, selection, display or refund.
        totals={}
        for part in recipe['inputs']:
            item=part['id']
            check(item in out['items'] and type(part['n'])==int and part['n']>0,key)
            totals[item]=totals.get(item,0)+part['n']
        recipe['inputs']=[{'id':item,'n':qty} for item,qty in totals.items()]
    out['fingerprint']=hashlib.sha256(json.dumps(out,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    return out

if __name__=='__main__':
    if hasattr(sys.stdout,'reconfigure'):sys.stdout.reconfigure(encoding='utf-8')
    parser=argparse.ArgumentParser()
    parser.add_argument('--check',action='store_true')
    args=parser.parse_args()
    target=ROOT/'content'/'catalog.json'
    out=compile_content(ROOT/'DesignPlan'/'FOGTIDE_策划配置.xlsx',ROOT/'DesignPlan'/'FOGTIDE_战斗与生态参数.json')
    s=json.dumps(out,indent=2,ensure_ascii=False)+'\n'
    if args.check:check(target.read_text('utf8')==s,'Outdated content; run npm run content')
    else:
        target.parent.mkdir(exist_ok=True)
        with target.open('w',encoding='utf8',newline='\n') as f:f.write(s)
    print('FOGTIDE',out['fingerprint'],{k:len(v) for k,v in out.items() if isinstance(v,(list,dict))})
