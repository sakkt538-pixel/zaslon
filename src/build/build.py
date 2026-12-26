#!/usr/bin/env python3
# Собирает папку сайта: python3 build.py [куда]. Источник - ../site (та же игра, что в Claude).
import os,re,sys,shutil,subprocess,hashlib,json,glob,datetime
HERE=os.path.dirname(os.path.abspath(__file__)); SRC=os.path.join(HERE,'../site'); OUT=sys.argv[1] if len(sys.argv)>1 else '/home/claude/zaslon'; URL='https://sakkt538-pixel.github.io/zaslon/'
NPM='/tmp/npm1/node_modules'
for f in os.listdir(OUT):
    if f=='.git' or re.match(r'google[0-9a-f]+\.html$',f): continue
    p=os.path.join(OUT,f); shutil.rmtree(p) if os.path.isdir(p) else os.remove(p)
for d in('data','models','tex'): shutil.copytree(f'{SRC}/{d}',f'{OUT}/{d}')
os.makedirs(f'{OUT}/licenses')
for f in glob.glob(f'{SRC}/lib/*LICENSE*'): shutil.copy(f,f'{OUT}/licenses/')
# один сжатый файл вместо двадцати: после обновления у игроков не смешаются старые и новые части
tmp='/tmp/zapp.js'; subprocess.check_call([f'{NPM}/.bin/esbuild',f'{SRC}/js/main.js','--bundle','--minify','--format=esm','--target=es2021',f'--alias:three={os.path.abspath(SRC)}/lib/three.module.min.js','--banner:js=window.SITE=1;','--legal-comments=eof',f'--outfile={tmp}','--log-level=warning','--charset=utf8'])
app='app.'+hashlib.sha256(open(tmp,'rb').read()).hexdigest()[:10]+'.js'; shutil.copy(tmp,f'{OUT}/{app}')
# шрифты со своего сайта
css=''; os.makedirs(f'{OUT}/fonts')
for fam,ws in(('sofia-sans-extra-condensed',(600,800,900)),('sofia-sans-semi-condensed',(500,700))):
    shutil.copy(f'{NPM}/@fontsource/{fam}/LICENSE',f'{OUT}/licenses/{fam}-OFL.txt')
    for w in ws:
        for b in re.findall(r'@font-face \{.*?\}',open(f'{NPM}/@fontsource/{fam}/{w}.css').read(),re.S):
            f=re.search(r'files/([\w-]+\.woff2)',b)[1]
            if not re.search(r'-(cyrillic|cyrillic-ext|latin|latin-ext)-\d',f): continue
            shutil.copy(f'{NPM}/@fontsource/{fam}/files/{f}',f'{OUT}/fonts/{f}'); b=re.sub(r'src:.*?;',f'src:url(fonts/{f}) format("woff2");',b,flags=re.S); css+=re.sub(r'\s+',' ',b)
s=open(f'{SRC}/index.html').read()
def cut(a,b,new='',n=1):
    global s
    i=s.index(a); j=s.index(b,i)+len(b); s=s[:i]+new+s[j:]
T='Заслон: онлайн-шутер в браузере, играть бесплатно с друзьями'; D='Бесплатный 3D-шутер прямо в браузере, на компьютере и телефоне. Играйте с друзьями по ссылке или с ботами: штурм, бой насмерть, гонка вооружений и ещё 8 режимов. Без установки и регистрации.'
ld={'@context':'https://schema.org','@type':'VideoGame','name':'Заслон','url':URL,'image':URL+'preview.jpg','description':D,'genre':['Шутер от первого лица','Тактический шутер'],'gamePlatform':['Веб-браузер'],'applicationCategory':'Game','operatingSystem':'Any','playMode':['MultiPlayer','SinglePlayer'],'inLanguage':'ru','isAccessibleForFree':True,'offers':{'@type':'Offer','price':0,'priceCurrency':'USD'}}
head=f'''<title>{T}</title>
<meta name="description" content="{D}"><link rel="canonical" href="{URL}">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' data: blob: wss: ws://127.0.0.1:*; media-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'">
<meta property="og:type" content="website"><meta property="og:site_name" content="Заслон"><meta property="og:title" content="Заслон: онлайн-шутер в браузере"><meta property="og:description" content="{D}"><meta property="og:url" content="{URL}"><meta property="og:image" content="{URL}preview.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:locale" content="ru_RU"><meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0c2a30"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="apple-mobile-web-app-title" content="Заслон">
<link rel="icon" href="icon.svg" type="image/svg+xml"><link rel="icon" href="icon-192.png" sizes="192x192"><link rel="apple-touch-icon" href="icon-180.png"><link rel="manifest" href="manifest.webmanifest">
<link rel="modulepreload" href="{app}"><link rel="preload" as="fetch" href="data/mapdata.json" crossorigin>
<script type="application/ld+json">{json.dumps(ld,ensure_ascii=False)}</script>'''
cut('<title>','</title>',head); cut('<meta name="claude:search"','>'); cut('<link rel="stylesheet" href="https://fonts.googleapis.com','>','<style>'+css+'</style>')
s=re.sub(r'<claude-share[^>]*></claude-share>','',s); cut('<script type="importmap">','</script>'); cut('<script type="module" src="js/main.js">','</script>',f'<script type="module" src="{app}"></script>')
cut('<p class="how" id="how">','</p>','<p class="how" id="how"></p>')
i=s.index('</p>',s.index('<p id="lt">'))+4; s=s[:i]+'<p id="ld">Бесплатный онлайн-шутер прямо в браузере, на компьютере и телефоне. Играйте с друзьями по ссылке или с ботами. 11 режимов: соревновательный, обычный, штурм, бой насмерть, командный бой, гонка вооружений, только АВП, напарники, только в голову, ножи и тренировка. Без установки и регистрации.</p>'+s[i:]
s=s.replace('#lt.err{','#load #ld{margin:4px auto 0;max-width:620px;font-size:16px;line-height:1.4;color:#fff;text-shadow:0 1px 4px #0c2a30,0 0 12px #0c2a30}#load #lt.err{margin:0 auto}#lt.err{',1)
s=s.replace('<div id="stage">',f'<noscript><h1>Заслон</h1><p>{D}</p><p>Для игры включите JavaScript.</p></noscript>\n<div id="stage">',1)
assert 'claude' not in s.lower()
open(f'{OUT}/index.html','w').write(s)
for n in(180,192,512): subprocess.check_call(['rsvg-convert','-w',str(n),'-h',str(n),f'{HERE}/icon.svg','-o',f'{OUT}/icon-{n}.png'])
shutil.copy(f'{HERE}/icon.svg',f'{OUT}/icon.svg')
if os.path.exists(f'{HERE}/preview.jpg'): shutil.copy(f'{HERE}/preview.jpg',f'{OUT}/preview.jpg')
json.dump({'name':'Заслон: онлайн-шутер','short_name':'Заслон','description':D,'lang':'ru','start_url':'./','scope':'./','display':'fullscreen','orientation':'landscape','background_color':'#0c2a30','theme_color':'#0c2a30','categories':['games'],'icons':[{'src':'icon-192.png','sizes':'192x192','type':'image/png'},{'src':'icon-512.png','sizes':'512x512','type':'image/png'},{'src':'icon-512.png','sizes':'512x512','type':'image/png','purpose':'maskable'}]},open(f'{OUT}/manifest.webmanifest','w'),ensure_ascii=False)
open(f'{OUT}/sitemap.xml','w').write(f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>{URL}</loc><lastmod>{datetime.date.today()}</lastmod></url></urlset>\n')
open(f'{OUT}/404.html','w').write(f'<!DOCTYPE html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>Страницы нет - Заслон</title><style>body{{margin:0;min-height:100vh;display:grid;place-content:center;gap:16px;text-align:center;background:#0c2a30;color:#fff;font:18px/1.4 system-ui,sans-serif}}a{{color:#17130a;background:#ffc21a;padding:14px 24px;font-weight:700;text-decoration:none}}</style><p>Такой страницы нет.</p><a href="{URL}">Открыть игру</a></html>')
open(f'{OUT}/.nojekyll','w').close()
open(f'{OUT}/README.md','w').write(f'''# Заслон

Бесплатный 3D-шутер от первого лица прямо в браузере, на компьютере и телефоне.

**Играть: {URL}**

- 11 режимов: соревновательный, обычный, штурм, бой насмерть, командный бой, гонка вооружений, только АВП, напарники, только в голову, ножи, тренировка.
- С друзьями по ссылке или с ботами, без регистрации.
- Управление на компьютере: WASD, мышь, R перезарядка, B закупка, Tab счёт. На телефоне кнопки на экране.

## Как устроена сеть

Своего сервера у игры нет. Игроки находят друг друга через открытые серверы сообщений (MQTT), а играют напрямую между собой (WebRTC). Поэтому игроки одного матча технически могут узнать IP-адреса друг друга.

## Чужие материалы

three.js и cannon-es (MIT), модель и движения бойца Mixamo, сетка кисти WebXR Input Profiles (MIT), фото асфальта Poly Haven (CC0), шрифты Sofia Sans (OFL). Тексты лицензий лежат в папке `licenses`.
''')
subprocess.check_call([f'{NPM}/.bin/esbuild',f'{HERE}/nettest.js','--bundle','--minify','--format=esm','--target=es2021',f'--outfile={OUT}/net.js','--log-level=warning','--charset=utf8'])
open(f'{OUT}/net.html','w').write('<!DOCTYPE html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>Проверка связи - Заслон</title><style>body{margin:0;padding:24px;background:#0c2a30;color:#fff;font:17px/1.5 system-ui,sans-serif}pre{white-space:pre-wrap;font:inherit}a{color:#ffc21a}</style><h1>Проверка связи</h1><p>Вы: <b id="me">...</b></p><p>Серверы знакомств: <span id="br">соединяемся</span></p><pre id="out"></pre><p><a href="./">К игре</a></p><script type="module" src="net.js"></script></html>')
# исходники рядом: из них собирается сайт
os.makedirs(f'{OUT}/src/build'); shutil.copytree(f'{SRC}/js',f'{OUT}/src/js'); shutil.copytree(f'{SRC}/lib',f'{OUT}/src/lib'); shutil.copy(f'{SRC}/index.html',f'{OUT}/src/index.src.html')
for f in('build.py','deploy.sh','nettest.js','icon.svg','preview.jpg'): shutil.copy(f'{HERE}/{f}',f'{OUT}/src/build/{f}')
open(f'{OUT}/src/README.md','w').write('Исходный код игры. Сайт в корне репозитория собирается из него скриптом `build/build.py`: js и lib вместе с папками data, models, tex лежат рядом с index.html (здесь он назван index.src.html), нужны node, esbuild и пакеты шрифтов @fontsource/sofia-sans-*.\n')
n=sum(os.path.getsize(os.path.join(r,f)) for r,_,F in os.walk(OUT) if '.git' not in r for f in F); print('файл игры',app,os.path.getsize(f'{OUT}/{app}')//1024,'КБ; всего',round(n/1048576,1),'МБ,',sum(len(F) for r,_,F in os.walk(OUT) if '.git' not in r),'файлов')
