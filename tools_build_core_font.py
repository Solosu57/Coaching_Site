import sys,re; sys.path.insert(0,'/home/claude/fontwork/shim')
from fontTools import subset
from fontTools.ttLib import TTCollection
cs=open('/home/claude/coaching_site/docs/fonts/fonts.css').read()
chars=set()
for block in cs.split('/*')[1:]:
    m=re.match(r'\s*noto-serif-tc-\[(\d+)\]-500',block)
    if not m or int(m.group(1))<121: continue
    r=re.search(r'unicode-range:\s*([^;]+);',block).group(1)
    for p in r.split(','):
        p=p.strip().replace('U+','')
        if '-' in p: a,b=p.split('-'); chars.update(range(int(a,16),int(b,16)+1))
        else: chars.add(int(p,16))
txt=''.join(open(f).read() for f in ['/home/claude/coaching_site/docs/index.html','/home/claude/coaching_site/Setup.gs','/home/claude/coaching_site/AddWT.gs','/home/claude/coaching_site/AddSolo.gs','/home/claude/coaching_site/Coach.gs','/home/claude/coaching_site/Code.gs','/home/claude/fontwork/sheet.txt'])
chars.update(ord(c) for c in txt if ord(c)>=0x2000)
chars.update(range(0x3000,0x3040)); chars.update(range(0xFF00,0xFF70)); chars.update(range(0x2010,0x2070))
print('chars',len(chars))
for w,f in [('500','Medium'),('600','SemiBold')]:
    col=TTCollection('/usr/share/fonts/opentype/noto/NotoSerifCJK-%s.ttc'%f)
    font=col.fonts[3]
    opt=subset.Options(); opt.flavor='woff2'; opt.name_IDs=[1,2,3,4,6]; opt.notdef_outline=True; opt.hinting=False
    sub=subset.Subsetter(opt); sub.populate(unicodes=sorted(chars)); sub.subset(font)
    out='/home/claude/coaching_site/docs/fonts/solo-serif-core-%s.woff2'%w
    font.flavor='woff2'; font.save(out); print(out)
