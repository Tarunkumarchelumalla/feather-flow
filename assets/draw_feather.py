"""Draws the Feather Flow feather strand by strand: python assets/draw_feather.py, then node assets/make_icon.mjs"""
import math,random
INK="#181621"
def feather(P,wl,wr,seed,splits_l,splits_r,n=230,small=False,base=.2):
    R=random.Random(seed)
    at=lambda t:tuple((1-t)**3*P[0][k]+3*(1-t)**2*t*P[1][k]+3*(1-t)*t*t*P[2][k]+t**3*P[3][k] for k in(0,1))
    def fr(t):
        a,b=at(max(0,t-.01)),at(min(1,t+.01)); d=math.hypot(b[0]-a[0],b[1]-a[1]); g=((b[0]-a[0])/d,(b[1]-a[1])/d); return g,(-g[1],g[0])
    def width(t,m): s=(t-base)/(1-base); return m*min(1,(s/.22)**.55)*(1-s**3.2)**.75 if 0<s<1 else 0
    out=[]
    for side,m,sp in((-1,wl,splits_l),(1,wr,splits_r)):
        cuts=[base]+sp+[1.001]
        for i in range(n):
            t=base+(1-base)*(i+.5)/n; w=width(t,m)
            if w<.4: continue
            k=max(j for j,c in enumerate(cuts) if c<=t); lo,hi=cuts[k],cuts[k+1]; u=(t-lo)/(hi-lo)
            lean=(1-u)*4.6*(k>0)-u*2.6*(k<len(cuts)-2)          # strands cling together in locks, leaving splits between them
            if small: lean*=1.5
            g,nn=fr(t); x,y=at(t); j=0 if small else R.uniform(-.7,.7)
            f=w*.82+lean+3; ex,ey=x+side*nn[0]*w+g[0]*(f+j),y+side*nn[1]*w+g[1]*(f+j)
            cx,cy=x+side*nn[0]*w*.62+g[0]*f*.28,y+side*nn[1]*w*.62+g[1]*f*.28
            v=255 if small else int(R.uniform(222,255)-(8 if side>0 else 0)); col=f"rgb({v},{v},{min(255,v+3)})"
            out.append(f'<path d="M{x:.2f} {y:.2f}Q{cx:.2f} {cy:.2f} {ex:.2f} {ey:.2f}" stroke="{col}" stroke-width="{1.5 if small else .62}"/>')
    if not small:
        for i in range(150):      # down: short soft tufts that lean towards the tip and curl over
            t=R.uniform(base-.05,base+.09); g,nn=fr(t); x,y=at(t); s=R.choice((-1,1)); l=R.uniform(3,8.5)*(1-abs(t-base-.01)*4); b=R.uniform(.05,.75); c=R.uniform(.1,.5)
            out.insert(0,f'<path d="M{x:.2f} {y:.2f}q{s*nn[0]*l*.45+g[0]*l*b:.2f} {s*nn[1]*l*.45+g[1]*l*b:.2f} {s*nn[0]*l+g[0]*l*(b-c):.2f} {s*nn[1]*l+g[1]*l*(b-c):.2f}" stroke="#fff" stroke-opacity="{R.uniform(.25,.6):.2f}" stroke-width=".5"/>')
    # the shaft: one smooth tapering shape, with a soft shadow beside it where it crosses the vane
    def taper(a,b,w0,w1,fill,dx=0):
        L=[];Rr=[]
        for i in range(41):
            t=a+(b-a)*i/40; g,nn=fr(t); x,y=at(t); w=(w0+(w1-w0)*i/40)/2; L.append((x+nn[0]*(dx-w),y+nn[1]*(dx-w))); Rr.append((x+nn[0]*(dx+w),y+nn[1]*(dx+w)))
        return f'<path d="M{" L".join(f"{p[0]:.2f} {p[1]:.2f}" for p in L+Rr[::-1])}Z" fill="{fill}" stroke="none"/>'
    if small: out+=[taper(base+.02,.86,4.2,2.2,INK),taper(0,base+.06,5,4.4,"#fff")]
    else: out+=[taper(base,.95,2.6,.5,"#a29db0",.55),taper(0,.95,3,.4,"#fff")]
    return "".join(out)
tile=lambda b:f'<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><rect width="100" height="100" rx="23" fill="{INK}"/><g fill="none" stroke-linecap="round">{b}</g></svg>'
big=[(15,89),(27,68),(46,36),(83,16)]
A=lambda s:feather(big,17,13,4,[.43,.66],[.36,.55],small=s,n=90 if s else 230)
here=__import__("pathlib").Path(__file__).parent; ui=here.parent/"ui"
(here/"icon.svg").write_text(tile(A(False))); (ui/"icon.svg").write_text(tile(A(True)))
(ui/"feather.svg").write_text(f'<svg viewBox="0 0 100 100" width="400" height="400" xmlns="http://www.w3.org/2000/svg"><g fill="none" stroke-linecap="round">{A(True)}</g></svg>')
