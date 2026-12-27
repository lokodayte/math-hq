from pathlib import Path
import json, collections, math, random
from fractions import Fraction as F
ROOT=Path(__file__).parent
OUT=ROOT/'content'
SRC={4:'program-2024',5:'program-2022',6:'program-2023',7:'program-2022',8:'program-2023',9:'program-2024',10:'program-2022',11:'program-2023',12:'program-2024'}
BR={'number':'Թվեր և թվաբանական գործողություններ','geometry':'Երկրաչափություն','model':'Տեքստային խնդիրներ և մոդելավորում','data':'Տվյալներ, հավանականություն և տրամաբանություն','algebra':'Հանրահաշիվ և ֆունկցիաներ','calculus':'Մաթեմատիկական անալիզի տարրեր'}
lessons=[]
for line in (OUT/'lessons.txt').read_text(encoding='utf8').splitlines():
 if not line.strip() or line.startswith('#'):continue
 fields=line.split('|');assert len(fields)==11,(fields[0],len(fields))
 id,grade,branch,title,prereq,rule,*items=fields;grade=int(grade)
 def chunks(s):
  # || is encoded as double vertical bars visually, but uses U+2016 internally to keep the source delimiter safe.
  return [x.strip().replace('‖','|') for x in s.split('=>')]
 ex=[];pr=[]
 for i,s in enumerate(items):
  a,b,c=chunks(s);assert a and b and c
  if i<2:ex.append(dict(id=f'{id}-e{i+1}',question=a,solution=b,answer=c))
  else:pr.append(dict(id=f'{id}-p{i-1}',question=a,answer=b,solution=c,hint=rule.replace('‖','|'),difficulty=['basic','standard','transfer'][i-2],pool='practice',answerMode='reviewable'))
 track='common'
 if grade==12 and branch=='geometry' and id!='g12-frustum':track='common'
 elif grade==12 and id in ('d12-logic','d12-condition'):track='standard'
 elif grade==12:track='advanced'
 elif grade in (10,11):track='placement-unverified'
 lessons.append(dict(id=id,grade=grade,branch=branch,title=title,prerequisites=[p.strip() for p in prereq.split(',') if p.strip()],explanation=rule.replace('‖','|'),workedExamples=ex,practice=pr,track=track,sourceReference=SRC[grade],alignmentStatus='provisional',languageReview='needs-native-teacher-review',estimatedMinutes=15))
# Validate DAG and sort topologically within grade, maintaining source order as much as possible.
by={l['id']:l for l in lessons};assert len(by)==len(lessons)
for l in lessons:
 for p in l['prerequisites']:assert p in by and by[p]['grade']<=l['grade'],(l['id'],p)
ordered=[];done=set()
for grade in range(4,13):
 remaining=[l for l in lessons if l['grade']==grade]
 while remaining:
  ready=next((l for l in remaining if set(l['prerequisites'])<=done),None)
  assert ready is not None,('cycle',remaining)
  ordered.append(ready);done.add(ready['id']);remaining.remove(ready)
lessons=ordered

def frac(f):
 f=F(f);return str(f.numerator) if f.denominator==1 else f'{f.numerator}/{f.denominator}'
def fmt(x): return frac(x) if isinstance(x,F) else str(x)
# Each function returns a new original prompt, exact answer, hint and worked explanation.
def gen(id,r):
 a=r.randint(3,30);b=r.randint(2,15);c=r.randint(2,12);d=r.randint(2,10)
 if id=='n4-place':
  x=r.randint(1000,9999);p=r.choice([10,100,1000]);n=x//p%10
  return f'{x} թվի { {10: "տասնավորների",100: "հարյուրավորների",1000: "հազարավորների"}[p]} կարգի թվանշանի արժեքը որքա՞ն է։',n*p,'Գտի՛ր նշված կարգի թվանշանը։',f'{n}×{p}={n*p}։'
 if id=='n4-add':
  a=r.randint(100,9999);b=r.randint(100,999);return f'{a}+{b}=?',a+b,'Համադրի՛ր նույն կարգերը։',f'{a}+{b}={a+b}։'
 if id=='n4-mul': return f'{a}×{b}=?',a*b,'Բաժանի՛ր արտադրիչը տասնյակների և միավորների։',f'{a}×{b}={a}×{b//10*10}+{a}×{b%10}={a*b}։'
 if id=='n4-div':return f'{a*b}÷{b}=?',a,'Գտի՛ր թիվը, որը բաժանարարով բազմապատկելիս տալիս է բաժանելին։',f'{b}×{a}={a*b}։'
 if id=='n4-order':return f'{a}+{b}×{c}=?',a+b*c,'Բազմապատկումը կատարի՛ր առաջինը։',f'{b}×{c}={b*c}, ապա {a}+{b*c}={a+b*c}։'
 if id=='n4-round':
  x=r.randint(101,9999);p=r.choice([10,100]);ans=(x+p//2)//p*p;return f'{x}-ը կլորացրո՛ւ մինչև մոտակա {"տասնյակ" if p==10 else "հարյուրյակ"}։',ans,'Ստուգի՛ր կլորացվող կարգից աջ թվանշանը։',f'Մոտակա պահանջվող կարգային միավորն է {ans}։'
 if id=='n4-part':return f'Գտի՛ր {a*b}-ի {c}/{b} մասը։',a*c,'Բաժանի՛ր հայտարարի վրա, ապա բազմապատկի՛ր համարիչով։',f'{a*b}÷{b}×{c}={a*c}։' if c<=b else f'{a*b}÷{b}×{c}={a*c}։'
 if id=='g4-line':return f'A({a}), B({a+b})։ Գտի՛ր AB հեռավորությունը։',b,'Մեծ կոորդինատից հանի՛ր փոքրը։',f'{a+b}−{a}={b}։'
 if id=='g4-area':return f'Ուղղանկյան կողմերն են {a} սմ և {b} սմ։ Գտի՛ր մակերեսի թվային արժեքը սմ²-ով։',a*b,'Մակերեսը կողմերի արտադրյալն է։',f'{a}×{b}={a*b} սմ²։'
 if id=='n4-units':return f'{a} մ {b} սմ-ը արտահայտի՛ր սանտիմետրերով (գրի՛ր միայն թիվը)։',100*a+b,'Մեկ մետրը 100 սանտիմետր է։',f'{a}×100+{b}={100*a+b} սմ։'
 if id=='w4-motion':return f'Մեքենան {a+30} կմ/ժ հաստատուն արագությամբ շարժվում է {b} ժամ։ Գտի՛ր ճանապարհը կմ-ով (միայն թիվը)։',(a+30)*b,'Ճանապարհ=արագություն×ժամանակ։',f'{a+30}×{b}={(a+30)*b} կմ։'
 if id=='n5-gcd':
  mode=r.choice(['gcd','lcm']);v=math.gcd(a,b) if mode=='gcd' else math.lcm(a,b);name='ԱԸԲ' if mode=='gcd' else 'ԱՓԸԲ';return f'{name}({a},{b})=?',v,'Գրի՛ր պարզ արտադրիչների վերլուծությունը կամ բաժանարարները/բազմապատիկները։',f'{name}({a},{b})={v}։'
 if id=='n5-frac':
  f=F(a,b);n=f.numerator*c;m=f.denominator*c;return f'Կրճատի՛ր {n}/{m} կոտորակը մինչև անկրճատելի տեսք։',f,'Գտի՛ր համարիչի և հայտարարի ընդհանուր բաժանարարը։',f'Երկուսն էլ բաժանի՛ր {c}-ի՝ {frac(f)}։'
 if id in ['n5-fadd','n5-fmul','n6-rational']:
  if id=='n6-rational':a=-a
  f,g=F(a,b),F(c,d);op=r.choice(['+','−']) if id!='n5-fmul' else r.choice(['×','÷'])
  if id=='n5-fadd' and op=='−' and f<g: a,b,c,d=c,d,a,b;f,g=g,f
  ans={'+':lambda:f+g,'−':lambda:f-g,'×':lambda:f*g,'÷':lambda:f/g}[op]()
  if op in ['+','−']:
   l=math.lcm(b,d);n=a*l//b;m=c*l//d;ex=f'Ընդհանուր հայտարարը {l} է։ {n}/{l} {op} {m}/{l} = {frac(ans)}։';h='Բեր ընդհանուր հայտարարի։'
  else:ex=f'{a}/{b} {op} {c}/{d} = '+(f'{a}/{b} × {d}/{c} = ' if op=='÷' else '')+f'{frac(ans)}։';h='Բաժանման դեպքում շրջի՛ր երկրորդ կոտորակը։'
  return f'Հաշվի՛ր ({a}/{b}) {op} ({c}/{d})։',ans,h,ex
 if id=='n5-fword':return f'Գրքի {c}/{b+c} մասը {a*c} էջ է։ Քանի՞ էջ ունի ամբողջ գիրքը։',a*(b+c),'Մասը բաժանի՛ր կոտորակի վրա։',f'{a*c}×{b+c}/{c}={a*(b+c)} էջ։'
 if id=='g5-volume':return f'Ուղղանկյունանիստի չափերն են {a}, {b}, {c} սմ։ Գտի՛ր ծավալը սմ³-ով (միայն թիվը)։',a*b*c,'V=abc։',f'{a}×{b}×{c}={a*b*c}։'
 if id=='n6-signed':return f'Հաշվի՛ր (−{a})+{b}։',b-a,'Համեմատի՛ր բացարձակ արժեքները։',f'{b}−{a}={b-a}։'
 if id=='n6-int':return f'Գտի՛ր −{a}-ի հակադիրը։',a,'Հակադիր թվերն ունեն հակառակ նշաններ։',f'−(−{a})={a}։'
 if id=='n6-ratio':return f'{a}/{b}=x/{b*c}։ Գտի՛ր x-ը։',a*c,'Կիրառի՛ր խաչաձև բազմապատկում։',f'{b}x={a}×{b*c}, x={a*c}։'
 if id=='n6-percent':return f'Գտի՛ր {100*a}-ի {b}%-ը։',a*b,'p%=p/100։',f'{100*a}×{b}/100={a*b}։'
 if id=='n6-eq':return f'x+{b}={a+b}։ x=?',a,'Հանի՛ր նույն թիվը երկու մասերից։',f'x={a+b}−{b}={a}։'
 if id=='a7-power':
  a=r.randint(2,5);b=r.randint(1,4);c=r.randint(1,4);return f'{a}^{b} × {a}^{c}=?',a**(b+c),'Նույն հիմքով աստիճանները բազմապատկելիս գումարի՛ր ցուցիչները։',f'{a}^({b}+{c})={a**(b+c)}։'
 if id=='a7-expr':return f'Հաշվի՛ր {a}x+{b}, երբ x={c}։',a*c+b,'Տեղադրի՛ր x-ի արժեքը։',f'{a}×{c}+{b}={a*c+b}։'
 if id=='a7-eq':return f'{a}x+{b}={a*c+b}։ Գտի՛ր x-ը։',c,'Հանի՛ր ազատ անդամը, ապա բաժանի՛ր գործակցի վրա։',f'{a}x={a*c}, x={c}։'
 if id=='a7-word':return f'Երկու հաջորդական բնական թվերի գումարը {2*a+1} է։ Գտի՛ր փոքր թիվը։',a,'Թվերը նշանակի՛ր x և x+1։',f'2x+1={2*a+1}, x={a}։'
 if id=='g7-par':
  a=r.randint(20,70);b=r.randint(20,90);return f'Եռանկյան անկյուններից երկուսն են {a}° և {b}°։ Գտի՛ր երրորդը (թվային արժեքը)։',180-a-b,'Ներքին անկյունների գումարը 180° է։',f'180−{a}−{b}={180-a-b}°։'
 if id=='a8-negpow':return f'{b}^(−2)=?',F(1,b*b),'a^(−n)=1/aⁿ։',f'1/{b}²=1/{b*b}։'
 if id=='a8-root':return f'√{a*a}=?',a,'Գտի՛ր ոչ բացասական թիվ, որի քառակուսին տրվածն է։',f'{a}²={a*a}։'
 if id=='a8-vieta':return f'x²−{a+b}x+{a*b}=0 հավասարման արմատների արտադրյալը։',a*b,'Վիետի թեորեմով արտադրյալը c/a է։',f'{a*b}/1={a*b}։'
 if id=='g8-area':return f'Եռանկյան հիմքը {a} սմ է, բարձրությունը՝ {b} սմ։ Գտի՛ր մակերեսը սմ²-ով (միայն թիվը)։',F(a*b,2),'S=ah/2։',f'{a}×{b}/2={frac(F(a*b,2))}։'
 if id=='g8-pyth':
  u,v,w=r.choice([(3,4,5),(5,12,13),(8,15,17),(7,24,25)]);k=r.randint(1,12);return f'Ուղղանկյուն եռանկյան էջերը {u*k} և {v*k} սմ են։ Գտի՛ր ներքնաձիգը սմ-ով (միայն թիվը)։',w*k,'c²=a²+b²։',f'√({u*k}²+{v*k}²)={w*k}։'
 if id=='d8-stats':return f'Գտի՛ր {a}, {b}, {c} թվերի թվաբանական միջինը։',F(a+b+c,3),'Գումարը բաժանի՛ր քանակի վրա։',f'({a}+{b}+{c})/3={frac(F(a+b+c,3))}։'
 if id=='a9-seq':return f'Թվաբանական պրոգրեսիայում a₁={a}, d={b}։ Գտի՛ր {c}-րդ անդամը։',a+(c-1)*b,'aₙ=a₁+(n−1)d։',f'{a}+({c}−1)×{b}={a+(c-1)*b}։'
 if id=='a9-geomseq':
  b=r.randint(2,4);c=r.randint(2,6);return f'Երկրաչափական պրոգրեսիայում b₁={a}, q={b}։ Գտի՛ր {c}-րդ անդամը։',a*b**(c-1),'bₙ=b₁q^(n−1)։',f'{a}×{b}^({c}−1)={a*b**(c-1)}։'
 if id=='d9-var':return f'Գտի՛ր {a} և {a+2*b} տվյալների դիսպերսիան (բաժանարար n)։',b*b,'Գտի՛ր միջինը, ապա շեղումների քառակուսիների միջինը։',f'Միջինը {a+b} է, շեղումները ±{b}, դիսպերսիան {b*b}։'
 if id=='g9-dot':return f'Հաշվի՛ր ({a},{b}) և ({c},−{d}) վեկտորների սկալյար արտադրյալը։',a*c-b*d,'Գումարի՛ր համապատասխան կոորդինատների արտադրյալները։',f'{a}×{c}−{b}×{d}={a*c-b*d}։'
 if id=='a10-roots':
  b=r.randint(2,15);return f'({b**3})^(2/3)=?',b*b,'Սկզբում հաշվի՛ր խորանարդ արմատը։',f'³√{b**3}={b}, ապա {b}²={b*b}։'
 if id=='a10-radian':
  a=r.randint(1,20);return f'{a*15}°-ը քանի՞ π ռադիան է։ Գրի՛ր π-ի գործակիցը։',F(a,12),'180°=π։',f'{a*15}/180={frac(F(a,12))}։'
 if id=='a11-exp':
  a=r.randint(2,7);b=r.randint(2,6);return f'{a}^x={a**b}։ Գտի՛ր x-ը։',b,'Աջ կողմը ներկայացրո՛ւ նույն հիմքով աստիճանով։',f'{a**b}={a}^{b}, x={b}։'
 if id=='a11-log':
  a=r.randint(2,9);b=r.randint(2,7);return f'log հիմք {a} ({a**b})=?',b,'Ո՞ր աստիճանն է տալիս լոգարիթմի արգումենտը։',f'{a}^{b}={a**b}։'
 if id=='a11-limit':return f'lim x→{c} ({a}x+{b})=?',a*c+b,'Գծային ֆունկցիան անընդհատ է։',f'{a}×{c}+{b}={a*c+b}։'
 if id=='a11-deriv':
  c=r.randint(1,8);return f'f(x)={a}x²+{b}x։ Գտի՛ր f′({c})-ը։',2*a*c+b,'Ածանցի՛ր, ապա տեղադրի՛ր x-ը։',f'f′(x)={2*a}x+{b}, f′({c})={2*a*c+b}։'
 if id=='a11-extrema':return f'f(x)=x²−{2*a}x+{b}։ Ո՞ր x-ի դեպքում է նվազագույնը։',a,'Գտի՛ր ածանցյալի զրոն։',f'2x−{2*a}=0, x={a}։'
 if id=='d11-count':return f'Կա {a} վերնաշապիկ և {b} տաբատ։ Քանի՞ տարբեր համադրություն կա՝ մեկական ընտրելով։',a*b,'Բազմապատկման սկզբունքը։',f'{a}×{b}={a*b}։'
 if id=='g11-prism':return f'Ուղիղ պրիզմայի հիմքի պարագիծը {a} սմ է, բարձրությունը՝ {b} սմ։ Կողմնային մակերեսի թվային արժեքը սմ²-ով։',a*b,'Sկ=Pհիմք×h։',f'{a}×{b}={a*b}։'
 if id=='a12-defint':return f'∫₀^{b} {a} dx=?',a*b,'Հաստատունի ինտեգրալը հաստատունը բազմապատկած միջակայքի երկարությամբ է։',f'{a}×({b}−0)={a*b}։'
 if id=='a12-area':return f'Հաշվի՛ր y={a}x և y=0 գծերի միջև [0,{b}] հատվածի մակերեսը։',F(a*b*b,2),'Ինտեգրի՛ր վերևի և ներքևի ֆունկցիաների տարբերությունը։',f'∫₀^{b} {a}x dx={a}×{b}²/2={frac(F(a*b*b,2))}։'
 if id=='d12-comb':
  a=r.randint(5,22);b=r.randint(2,min(5,a-1));return f'{a} հոգուց {b} հոգանոց թիմերի քանակը։',math.comb(a,b),'Հերթականությունը կարևոր չէ, կիրառի՛ր զուգորդություն։',f'C({a},{b})={a}!/({b}!({a}−{b})!)={math.comb(a,b)}։'
 if id=='d12-sets':return f'A բազմությունն ունի {a}, B բազմությունը՝ {b} տարր։ Քանի՞ տարր ունի A×B-ն։',a*b,'Բազմապատկի՛ր տարրերի քանակները։',f'{a}×{b}={a*b}։'
 if id=='d12-normal':return f'μ={a*b}, σ={b}, x={a*b+b*c}։ Գտի՛ր z-ը։',c,'z=(x−μ)/σ։',f'({a*b+b*c}−{a*b})/{b}={c}։'
 if id=='g12-vol':return f'Բուրգի հիմքի մակերեսը {3*a} սմ² է, բարձրությունը՝ {b} սմ։ Գտի՛ր ծավալը սմ³-ով (միայն թիվը)։',a*b,'V=Sհիմք·h/3։',f'{3*a}×{b}/3={a*b}։'
 if id=='n4-divis':
  x=r.randint(100,9999);p=r.choice([2,5,10]);return f'{x}-ը {p}-ի բաժանելիս մնացորդը որքա՞ն է։',x%p,'Բաժանելիությունը ստուգի՛ր վերջին թվանշանով։',f'{x}={p}×{x//p}+{x%p}։'
 if id=='n4-fcomp':
  a=r.randint(2,8);b=r.randint(a+1,12);c=r.randint(b+1,20);return f'{a}/{b} և {a}/{c} կոտորակներից մեծի հայտարարը որքա՞ն է։',b,'Նույն համարիչի դեպքում փոքր հայտարարով կոտորակն է մեծ։',f'{b}<{c}, ուստի {a}/{b}>{a}/{c}։'
 if id=='d4-data':return f'Երեք օրվա ընթացքում կարդացել են {a}, {b}, {c} էջ։ Քանի՞ էջ ընդհանուր։',a+b+c,'Գումարի՛ր երեք տվյալները։',f'{a}+{b}+{c}={a+b+c}։'
 if id=='n5-mixed':
  a=r.randint(1,10);b=r.randint(2,12);c=r.randint(1,b-1);return f'{a} {c}/{b} խառը թիվը գրի՛ր անկանոն կոտորակով։',F(a*b+c,b),'Ամբողջ մասը բազմապատկի՛ր հայտարարով և գումարի՛ր համարիչը։',f'({a}×{b}+{c})/{b}={a*b+c}/{b}։'
 if id=='n5-mixedops':
  c=r.randint(1,b-1);d=r.randint(2,9);f=F(a*b+c,b)+F(d*b+1,b);return f'{a} {c}/{b}+{d} 1/{b}=?',f,'Խառը թվերը վերածի՛ր անկանոն կոտորակների։',f'{a*b+c}/{b}+{d*b+1}/{b}={frac(f)}։'
 if id=='d5-mean':return f'Գտի՛ր {a}, {b}, {c}, {d} թվերի թվաբանական միջինը։',F(a+b+c+d,4),'Գումարը բաժանի՛ր 4-ի։',f'({a}+{b}+{c}+{d})/4={frac(F(a+b+c+d,4))}։'
 if id=='g5-circle':return f'Շրջանագծի տրամագիծը {2*a} սմ է։ Գտի՛ր շառավիղը սմ-ով (միայն թիվը)։',a,'d=2r։',f'{2*a}/2={a}։'
 if id=='g5-angle':
  a=r.randint(20,160);return f'Փռված անկյունը բաժանված է {a}° և x անկյունների։ Գտի՛ր x-ի թվային արժեքը։',180-a,'Փռված անկյունը 180° է։',f'180−{a}={180-a}°։'
 if id=='n6-dec':
  a=r.randint(10,999);b=r.randint(10,999);fa,fb=F(a,100),F(b,100);s1=f'{a//100},{a%100:02}';s2=f'{b//100},{b%100:02}';return f'{s1}+{s2}=?',fa+fb,'Համադրի՛ր տասնորդական կարգերը։',f'({a}+{b})/100={frac(fa+fb)}։'
 if id=='n6-decround':
  a=r.randint(1001,9999);ans=F((a+5)//10,100);return f'{a//1000},{a%1000:03}-ը կլորացրո՛ւ մինչև հարյուրերորդականներ։',ans,'Ստուգի՛ր հազարերորդականների թվանշանը։',f'Մոտակա հարյուրերորդականը {frac(ans)} է։'
 if id=='n6-prop':return f'{b} կգ ապրանքն արժե {100*a*b} դրամ։ Որքա՞ն կարժենա {c} կգ-ը նույն գնով (միայն թիվը)։',100*a*c,'Սկզբում գտի՛ր մեկ կգ-ի գինը։',f'{100*a*b}/{b}={100*a}, ապա ×{c}={100*a*c}։'
 if id=='d6-prob':return f'Տուփում կա {a} կարմիր և {b} սպիտակ գնդիկ։ Հավասարահնար ընտրությամբ մեկ գնդիկ վերցնելիս կարմիրի հավանականությունը։',F(a,a+b),'Նպաստավոր ելքերի թիվը բաժանի՛ր բոլոր ելքերի թվին։',f'{a}/({a}+{b})={frac(F(a,a+b))}։'
 if id=='w6-share':return f'{a*(b+c)} դրամը բաժանել են {b}:{c} հարաբերությամբ։ Առաջին մասը քանի՞ դրամ է (միայն թիվը)։',a*b,'Ամբողջը բաժանի՛ր հարաբերության անդամների գումարին։',f'{a*(b+c)}/({b}+{c})×{b}={a*b}։'
 if id=='a7-monom':return f'{a}x²y միանդամը բազմապատկել են {b}xy² միանդամով։ Գտի՛ր ստացված միանդամի թվային գործակիցը։',a*b,'Բազմապատկի՛ր թվային գործակիցները։',f'{a}×{b}={a*b}։'
 if id=='a7-poly':return f'(x+{a})(x+{b}) բացելիս x-ի գործակիցը որքա՞ն է։',a+b,'Գումարի՛ր երկու խաչաձև արտադրյալների գործակիցները։',f'x²+{a+b}x+{a*b}։'
 if id=='a7-ident':return f'(x+{a})² բացվածքում x-ի գործակիցը որքա՞ն է։',2*a,'Կիրառի՛ր գումարի քառակուսու բանաձևը։',f'x²+{2*a}x+{a*a}։'
 if id=='a7-cube':return f'(x+{a})³ բացվածքում x²-ի գործակիցը որքա՞ն է։',3*a,'Գումարի խորանարդում x²-ի գործակիցը 3a է։',f'3×{a}={3*a}։'
 if id=='a7-func':return f'y={a}x−{b}, x={c}։ Գտի՛ր y-ը։',a*c-b,'Տեղադրի՛ր x-ի արժեքը։',f'{a}×{c}−{b}={a*c-b}։'
 if id=='g7-tri':
  a=r.randint(1,60);return f'Եռանկյան A անկյունը {2*a}° է։ Կիսորդով ստացված անկյան թվային արժեքը։',a,'Կիսորդը անկյունը բաժանում է երկու հավասար մասի։',f'{2*a}/2={a}°։'
 if id=='w7-interest':return f'{1000*a} դրամ՝ տարեկան {b}% պարզ տոկոսով {c} տարի։ Գտի՛ր վերջնական գումարը դրամով (միայն թիվը)։',1000*a+10*a*b*c,'A=P(1+rt)։',f'{1000*a}(1+{b}/100×{c})={1000*a+10*a*b*c}։'
 if id=='a8-quad':return f'x²−{a+b}x+{a*b}=0 հավասարման մեծագույն արմատը։',max(a,b),'Փնտրի՛ր երկու թիվ, որոնց գումարը և արտադրյալը տրված են։',f'(x−{a})(x−{b})=0, մեծագույնը {max(a,b)}։'
 if id=='a8-radeq':return f'√(x+{b})={c}։ Գտի՛ր x-ը։',c*c-b,'Քառակուսի բարձրացրո՛ւ երկու մասերը, ապա ստուգի՛ր լուծումը։',f'x={c}²−{b}={c*c-b}։'
 if id=='g8-quad':return f'Սեղանի հիմքերն են {a} և {b} սմ։ Միջին գծի երկարությունը սմ-ով (միայն թիվը)։',F(a+b,2),'Միջին գիծը հիմքերի կիսագումարն է։',f'({a}+{b})/2={frac(F(a+b,2))}։'
 if id=='g8-sim':return f'Նման եռանկյունների համապատասխան կողմերի հարաբերությունը 1:{b} է։ Փոքր եռանկյան մակերեսը {a} է։ Գտի՛ր մեծի մակերեսը։',a*b*b,'Մակերեսների հարաբերությունը նմանության գործակցի քառակուսին է։',f'{a}×{b}²={a*b*b}։'
 if id=='g8-coordinate':return f'A({a},{b}) և B({a+c},{b}) կետերի հեռավորությունը։',c,'Կետերն ունեն նույն y-ը։',f'{a+c}−{a}={c}։'
 if id=='d8-geoprob':return f'Հավասարաչափ ընտրված կետը {a+b} սմ հատվածի {a} սմ մասում ընկնելու հավանականությունը։',F(a,a+b),'Երկարությունների հարաբերությունը։',f'{a}/{a+b}={frac(F(a,a+b))}։'
 if id=='a9-rateq':return f'{a*c}/(x−{b})={a}։ Գտի՛ր x-ը։',b+c,'Նախ x≠'+str(b)+', ապա բազմապատկի՛ր հայտարարով։',f'x−{b}={c}, x={b+c}։'
 if id=='a9-poldiv':return f'P(x)=x²+{a}x+{b}։ P(x)-ը x−{c}-ի վրա բաժանելիս մնացորդը որքա՞ն է։',c*c+a*c+b,'Բեզուի թեորեմով մնացորդը P(c)-ն է։',f'P({c})={c*c+a*c+b}։'
 if id=='g9-circle':
  a=r.randint(10,170);return f'Կենտրոնային անկյան չափը {2*a}° է։ Նույն աղեղի վրա հենված ներգծյալ անկյան թվային արժեքը։',a,'Ներգծյալ անկյունը կենտրոնայինի կեսն է։',f'{2*a}/2={a}°։'
 if id=='g9-tangent':return f'Հատվող լարերից մեկի հատվածներն են {a} և {b*c}, մյուսի հատվածներից մեկը՝ {b}։ Գտի՛ր մյուս հատվածը։',a*c,'Լարերի հատվածների արտադրյալները հավասար են։',f'{a}×{b*c}/{b}={a*c}։'
 if id=='g9-heron':return f'Եռանկյան կիսապարագիծը {a} է, մակերեսը {a*b}։ Ներգծած շրջանագծի շառավիղը։',b,'S=pr։',f'{a*b}/{a}={b}։'
 if id=='d9-prob':return f'Անկախ A,B պատահույթների P(A)=1/{b}, P(B)=1/{c}։ Գտի՛ր P(A∩B)։',F(1,b*c),'Անկախ պատահույթների հատման հավանականությունը արտադրյալն է։',f'1/{b}×1/{c}=1/{b*c}։'
 if id=='a10-rad':return f'f(x)=x^(−2)։ Գտի՛ր f({a})։',F(1,a*a),'Բացասական ցուցիչը նշանակում է հակադարձ մեծություն։',f'1/{a}²=1/{a*a}։'
 if id=='g10-perp':
  u,v,w=r.choice([(3,4,5),(5,12,13),(8,15,17)]);k=r.randint(1,12);return f'Կետից հարթության հեռավորությունը {u*k} է, թեքը՝ {w*k}։ Գտի՛ր թեքի պրոյեկցիայի երկարությունը։',v*k,'Կիրառի՛ր Պյութագորասի թեորեմը։',f'√({w*k}²−{u*k}²)={v*k}։'
 if id=='g10-3d':return f'({a},{b},{c}) և ({d},1,−1) վեկտորների սկալյար արտադրյալը։',a*d+b-c,'Բազմապատկի՛ր համապատասխան կոորդինատները։',f'{a}×{d}+{b}−{c}={a*d+b-c}։'
 if id=='a11-logeq':
  a=r.randint(2,6);b=r.randint(2,5);return f'log հիմք {a} (x−{c})={b}։ Գտի՛ր x-ը։',a**b+c,'Լոգարիթմական հավասարումը վերածի՛ր ցուցչայինի։',f'x−{c}={a}^{b}={a**b}, x={a**b+c}։'
 if id=='d11-corr':return f'Մոտարկող ուղիղը y={a}x+{b} է։ Կանխատեսի՛ր y-ը x={c} դեպքում։',a*c+b,'Տեղադրի՛ր x-ի արժեքը։',f'{a}×{c}+{b}={a*c+b}։'
 if id=='a12-integral':return f'∫ {a*b}x^({b-1}) dx = A·x^{b}+C։ Գտի՛ր A-ն։',a,'Աստիճանային ֆունկցիայի ինտեգրման կանոն։',f'{a*b}/{b}={a}։'
 if id=='d12-binomial':
  a=r.randint(3,12);b=r.randint(0,a);return f'(x+1)^{a} բացվածքում x^{b}-ի գործակիցը։',math.comb(a,b),'Գործակիցը C(n,k) է։',f'C({a},{b})={math.comb(a,b)}։'
 if id=='g12-rotvol':return f'Գլանի շառավիղը {a} է, բարձրությունը՝ {b}։ Ծավալը Aπ է։ Գտի՛ր A-ն։',a*a*b,'V=πr²h։',f'{a}²×{b}={a*a*b}։'
 return None
r=random.Random(20261227)
variants=[]
for l in lessons:
 id=l['id'];seen=set();count=0
 for _ in range(500):
  item=gen(id,r)
  if item is None:break
  q,ans,h,sol=item
  if id=='n4-part':
   # Grade 4 uses proper fractions; skip generated improper ones.
   import re
   m=re.search(r'(\d+)/(\d+) մասը',q)
   if m and int(m[1])>int(m[2]):continue
  if q in seen:continue
  seen.add(q);count+=1
  pool='practice' if count<=8 else 'mastery' if count<=14 else 'review' if count<=20 else 'diagnostic'
  variants.append(dict(id=f'{id}-v{count:02}',lessonId=id,question=q,answer=fmt(ans),solution=sol,hint=h,answerMode='rational',difficulty='standard',pool=pool))
  if count==24:break
 l['variantCount']=count
 l['masteryEvidenceAvailable']=count>=20
# Explicitly avoid assuming grade 12 standard/advanced labels for amended curriculum.
manifest={'version':'0.1.0','locale':'hy-AM','grades':list(range(4,13)),'branchLabels':BR,'curriculumStatus':'provisional; detailed 2026 annex inaccessible','lessonCount':len(lessons),'workedExampleCount':sum(len(l['workedExamples']) for l in lessons),'authoredPracticeCount':sum(len(l['practice']) for l in lessons),'variantCount':len(variants),'variantsByPool':dict(collections.Counter(v['pool'] for v in variants)),'lessonsWithMasteryPools':sum(l['masteryEvidenceAvailable'] for l in lessons),'lessonCountByGrade':dict(collections.Counter(l['grade'] for l in lessons))}
for name,data in [('curriculum.json',lessons),('variants.json',variants),('manifest.json',manifest)]:
 (OUT/name).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
print(json.dumps(manifest,ensure_ascii=False,indent=2))
