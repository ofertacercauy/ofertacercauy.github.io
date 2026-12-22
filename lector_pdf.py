"""Lector mínimo de texto de PDF, solo con la biblioteca estándar."""
import re, zlib
def objetos(d):
    O={}
    for m in re.finditer(rb"(?<!\d)(\d+)\s+0\s+obj\b(.*?)\bendobj",d,re.S): O[int(m[1])]=m[2]
    for n,b in list(O.items()):
        if b"/ObjStm" in b[:300]:
            t=flujo(b); k=int(re.search(rb"/N\s+(\d+)",b)[1]); f=int(re.search(rb"/First\s+(\d+)",b)[1]); c=list(map(int,t[:f].split()[:2*k]))
            for i in range(k):
                a=c[2*i+1]; z=c[2*i+3] if i+1<k else len(t)-f; O.setdefault(c[2*i],t[f+a:f+z])
    return O
def flujo(b):
    m=re.search(rb"stream\r?\n(.*?)\r?\nendstream",b,re.S) or re.search(rb"stream\r?\n(.*)endstream",b,re.S)
    if not m: return b""
    if b"/FlateDecode" in b[:m.start()]:
        try: return zlib.decompressobj().decompress(m[1])
        except zlib.error: return b""
    return m[1]
def mapa(t):
    M={}; u=lambda h:bytes.fromhex(h.decode()).decode("utf-16-be","replace")
    for s in re.findall(rb"beginbfchar(.*?)endbfchar",t,re.S):
        for a,b in re.findall(rb"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>",s): M[int(a,16)]=u(b)
    for s in re.findall(rb"beginbfrange(.*?)endbfrange",t,re.S):
        for a,b,c in re.findall(rb"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(\[.*?\]|<[0-9A-Fa-f]+>)",s,re.S):
            a,b=int(a,16),int(b,16)
            if c[:1]==b"[":
                for i,x in enumerate(re.findall(rb"<([0-9A-Fa-f]+)>",c)): M[a+i]=u(x)
            else:
                x=c[1:-1]; n=int(x,16)
                for i in range(b-a+1): M[a+i]=u(b"%0*X"%(len(x),n+i))
    return M
def paginas(d):
    """[(x, y, tamaño, texto)] de cada página"""
    O=objetos(d); R=lambda b,k:(m:=re.search(rb"/"+k+rb"\s+(\d+)\s+0\s+R",b)) and O.get(int(m[1]),b"")
    orden=[]
    raiz=next((n for n,b in O.items() if re.search(rb"/Type\s*/Pages\b",b) and not re.search(rb"/Parent\b",b)),None)
    def baja(n):
        b=O.get(n,b"")
        k=re.search(rb"/Kids\s*\[(.*?)\]",b,re.S)
        if k: [baja(int(x)) for x in re.findall(rb"(\d+)\s+0\s+R",k[1])]
        elif re.search(rb"/Type\s*/Page\b",b): orden.append(b)
    if raiz: baja(raiz)
    F={}
    def fuente(n):
        if n not in F:
            b=O.get(n,b""); t=R(b,b"ToUnicode"); F[n]=(mapa(flujo(t)) if t else {}, b"/Identity-H" in b)
        return F[n]
    for p in orden:
        rec=R(p,b"Resources") or p; fr=R(rec,b"Font") or (re.search(rb"/Font\s*<<(.*?)>>",rec,re.S) or [b"",b""])[1]
        fu={a:int(b) for a,b in re.findall(rb"/([\w+.-]+)\s+(\d+)\s+0\s+R",fr)}
        c=re.search(rb"/Contents\s*(\[.*?\]|\d+\s+0\s+R)",p,re.S); t=b"\n".join(flujo(O.get(int(x),b"")) for x in re.findall(rb"(\d+)\s+0\s+R",c[1])) if c else b""
        sal=[]; ctm=[1,0,0,1,0,0]; pila=[]; tm=[1,0,0,1,0,0]; tl=tm[:]; f=({},False); tam=1; lead=0
        mul=lambda a,b:[a[0]*b[0]+a[1]*b[2],a[0]*b[1]+a[1]*b[3],a[2]*b[0]+a[3]*b[2],a[2]*b[1]+a[3]*b[3],a[4]*b[0]+a[5]*b[2]+b[4],a[4]*b[1]+a[5]*b[3]+b[5]]
        def dec(x):
            if x[:1]==b"<": z=re.sub(rb"\s",b"",x[1:-1]); z=bytes.fromhex((z+b"0"*(len(z)%2)).decode())
            else: z=re.sub(rb"\\([0-7]{1,3}|.)",lambda m:bytes([int(m[1],8)&255]) if m[1][:1].isdigit() else {b"n":b"\n",b"r":b"\r",b"t":b"\t"}.get(m[1],m[1]),x[1:-1],flags=re.S)
            if f[1]: return "".join(f[0].get(int.from_bytes(z[i:i+2],"big"),"") for i in range(0,len(z),2))
            return "".join(f[0].get(b) or bytes([b]).decode("cp1252","replace") for b in z)
        P=[]
        for m in re.finditer(rb"\((?:\\.|[^\\()])*\)|<[0-9A-Fa-f\s]*>|\[|\]|/[\w+.-]+|-?\d*\.?\d+|[A-Za-z'\"*]+",t,re.S):
            k=m[0]
            if not k[:1].isalpha() and k not in(b"'",b'"',b"T*"): P.append(k); continue
            try:
                nums=lambda n:[float(x) for x in P[-n:]]
                if k==b"q": pila.append(ctm)
                elif k==b"Q": ctm=pila.pop() if pila else ctm
                elif k==b"cm": ctm=mul(nums(6),ctm)
                elif k==b"BT": tm=tl=[1,0,0,1,0,0]
                elif k==b"Tf": f=fuente(fu.get(P[-2][1:],-1)); tam=float(P[-1])
                elif k==b"Tm": tm=tl=nums(6)
                elif k in(b"Td",b"TD"): x,y=nums(2); tm=tl=mul([1,0,0,1,x,y],tl); lead=-y if k==b"TD" else lead
                elif k==b"TL": lead=float(P[-1])
                elif k==b"T*": tm=tl=mul([1,0,0,1,0,-lead],tl)
                elif k in(b"Tj",b"TJ",b"'"):
                    s=""
                    for x in P:
                        if x[:1] in b"(<": s+=dec(x)
                        elif re.match(rb"-\d",x) and float(x)<-180: s+=" "
                    r=mul(tm,ctm); sal.append((r[4],r[5],abs(tam*r[3]) or abs(tam*r[1]),s))
            except (ValueError,IndexError): pass
            P=[]
        yield sal
