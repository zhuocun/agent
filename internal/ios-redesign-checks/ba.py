from PIL import Image,ImageDraw,ImageFont
import glob
F=ImageFont.truetype(sorted(glob.glob('/usr/share/fonts/truetype/**/*Sans*Bold.ttf',recursive=True)+glob.glob('/usr/share/fonts/**/*.ttf',recursive=True))[0],26)
O='/tmp/ref/out/ba-';T={'light':('light','Light'),'dark':('dark','Dark'),'safari-light':('wklight','Safari fallback, light (WebKitGTK, on screen)'),'safari-dark':('wkdark','Safari fallback, dark (WebKitGTK, on screen)')}
for n,(k,t) in T.items():
    im=[[Image.open(f'{O}{v}-{k}-{s}.png').convert('RGB') for v in('before','after')] for s in('chat','menu','list')]
    w=600;im=[[i.resize((w,round(i.height*w/i.width)),Image.LANCZOS) for i in r] for r in im];h=im[0][0].height
    c=Image.new('RGB',(6*w+5*24+48,h+110),'#8a8d94');d=ImageDraw.Draw(c)
    for a,r in enumerate(im):
        for b,i in enumerate(r):
            x=24+(a*2+b)*(w+24);c.paste(i,(x,86));d.text((x+6,44),('Before','After')[b],fill='white',font=F)
    d.text((30,8),t,fill='white',font=F);c.save(f'/tmp/ref/stage/before-after/glass-{n}.png');print(n,c.size)
for n,(k,t) in T.items():
    c=Image.new('RGB',(1640,830),'#8a8d94');d=ImageDraw.Draw(c);d.text((20,8),t+', close up',fill='white',font=F)
    for b,v in enumerate(('before','after')):
        for a,s in enumerate(('chat','list')):
            i=Image.open(f'{O}{v}-{k}-{s}.png').convert('RGB');i=i.resize((790,round(i.height*790/i.width)),Image.LANCZOS);h=i.height;top=(0,60 if 'wk' in k else 90)
            y=84+a*370;top=0 if 'wk' in k else 90
            c.paste(i.crop((0,top,790,top+140)),(20+b*810,y));c.paste(i.crop((0,h-215,790,h-5)),(20+b*810,y+146))
        d.text((26+b*810,46),('Before','After')[b],fill='white',font=F)
    c.save(f'/tmp/ref/stage/before-after/glass-{n}-closeup.png')
