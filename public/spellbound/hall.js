/* METAR GO, theme "Spellbound" (5.71.0): the weather hall behind the app and the startup film. WebGL 2, no library.
   Who loads it: only users with the feature "spellbound" who picked the theme (index.html at launch, spell.js after it).
   Everything here was modelled and written for this app; no names, crests, music or lettering from any book or film.

   1 Shaders   2 Stained glass and engraving   3 The hall   4 The film and the weather that drives it   5 The conductor   6 At launch
   hall-data.js holds the model with its baked light, the light maps for the brass and the METAR GO lettering.
   Rules for the shaders: inside a branch read pictures with textureLod or textureGrad, plain texture() only outside (Safari draws thin lines otherwise).
   Never pow() of a number that can be negative, squares with sq(): at the edge of a surface seen from the side a value can lie a little outside of its range, and Safari then
   draws black dots with a halo (Chromium does not show them). */

/* ================================================================ 1  SHADERS */
/* The materials and lights of the weather hall, as programs for the graphics chip (WebGL 2).
   Rule from the app: pictures are read with textureLod, or with texture() only outside of any `if` (iPads draw faint lines otherwise). */
(() => {
  'use strict';
  const W = window.Spell = window.Spell || {};
  const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
#define sat(x) clamp(x,0.,1.)
uniform float T; uniform sampler2D Nz;
float sm(float a,float b,float x){float t=sat((x-a)/(b-a));return t*t*(3.-2.*t);} /* smoothstep that may run downwards, too */
float sq(float x){return x*x;}
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 h3(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yxz+33.33);return fract((q.xxy+q.yzz)*q.zyx);}
vec3 warm(float k){return k*mix(vec3(1.,.44,.13),vec3(1.,.64,.31),sat(k*1.1));}
`;
  const QUAD = `#version 300 es
in vec2 p; out vec2 uv; void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}`;

  /* tileable noise, made once: broad clouds, fine grain, wood grain, medium clouds */
  const NOISE = `#version 300 es
precision highp float; precision highp int; in vec2 uv; out vec4 o;
float r(ivec2 p,ivec2 n,int s){p=((p%n)+n)%n;uvec2 q=uvec2(p+ivec2(s*71,s*37));uint h=(q.x*1597334673u)^(q.y*3812015801u);h=(h^(h>>15))*2246822519u;h^=h>>13;return float(h>>8)/16777215.;}
float vn(vec2 u,ivec2 n,int s){vec2 x=u*vec2(n),i=floor(x),f=x-i;f=f*f*f*(f*(f*6.-15.)+10.);ivec2 k=ivec2(i);return mix(mix(r(k,n,s),r(k+ivec2(1,0),n,s),f.x),mix(r(k+ivec2(0,1),n,s),r(k+ivec2(1,1),n,s),f.x),f.y);}
float fb(ivec2 n,int s,int c){float a=.5,v=0.,w=0.;for(int i=0;i<c;i++){v+=a*vn(uv,n,s+i*7);w+=a;n*=2;a*=.54;}return clamp((v/w-.5)*2.3+.5,0.,1.);}
void main(){o=vec4(fb(ivec2(4),1,7),fb(ivec2(40),2,4),fb(ivec2(5,48),3,4),fb(ivec2(9),4,6));}`;

  /* ───────── the sky that the vault opens to ───────── */
  const SKY = `
uniform vec3 SkZ,SkH,CloL,CloD; uniform vec4 Mo,Wx; /* moon or sun: direction, strength. Wx: cloud cover, stars, flash, sun instead of moon */ uniform vec2 Wv; uniform vec4 Bolt;
float cl(vec2 u){vec2 w=-Wv*T*.0035;float a=textureLod(Nz,u*.085+w,0.).r,b=textureLod(Nz,u*.21+w*1.5+a*.10,0.).a,c=textureLod(Nz,u*.62+w*2.4+b*.05,0.).a;return a*.56+b*.31+c*.17;}
vec3 star(vec2 u,float k){vec2 i=floor(u),f=u-i-.5;vec3 h=h3(i+k*17.);float on=step(h.z,.42);vec2 p=(h.xy-.5)*.72;f-=p;float d=dot(f,f),b=.25+2.2*pow(fract(h.z*31.7),5.),tw=.72+.28*sin(T*(1.5+4.*h.x)+h.y*43.);
 float g=exp(-d*2600./(.6+b*.5)),c=exp(-abs(f.x)*95.)*exp(-abs(f.y)*14.)+exp(-abs(f.y)*95.)*exp(-abs(f.x)*14.);return on*tw*b*(g*1.7+c*.10*step(1.1,b))*mix(vec3(1.,.82,.62),vec3(.72,.84,1.25),h.x);}
vec3 sky(vec3 d){float z=max(d.z,.04);vec2 u=d.xy/(z+.20);vec3 c=mix(SkH,SkZ,sm(.05,.9,d.z));float st=Wx.y;
 if(st>.01){float n=textureLod(Nz,u*.11+.2,0.).r,q=dot(u,vec2(.83,-.56))+.42+(n-.5)*.7,mw=exp(-q*q*3.4),du=textureLod(Nz,u*.27+.31,0.).a,dk=textureLod(Nz,u*.6+.77,0.).r;
  c+=st*mw*sm(.18,.8,du)*mix(vec3(.05,.07,.17),vec3(.20,.13,.17),dk)*1.15;c+=st*(star(u*7.,1.)+star(u*13.+3.1,2.)*.8+star(u*24.+7.7,3.)*.5*(.4+2.2*mw));}
 float md=dot(d,Mo.xyz),an=acos(clamp(md,-1.,1.));
 if(Wx.w<.5){float R=.062;vec3 t1=normalize(cross(Mo.xyz,vec3(0.,0.,1.))),t2=cross(t1,Mo.xyz);vec2 m=vec2(dot(d,t1),dot(d,t2))/R;float r2=dot(m,m);if(r2<1.2&&md>0.){float nz=sqrt(max(1.-r2,0.));float ph=sat(dot(vec3(m,nz),normalize(vec3(-.93,.33,.10)))*2.2+.05);float ma=textureLod(Nz,m*.17+.13,0.).r;vec3 mc=mix(vec3(.62,.66,.78),vec3(1.05,1.02,.95),sm(.3,.7,ma));c=mix(c,mc*(ph*2.6+.03)*Mo.w,sm(1.04,.96,r2));}
  c+=Mo.w*vec3(.42,.55,1.)*(.16*exp(-an*7.)+.55*exp(-an*30.));}
 else c+=Mo.w*(vec3(1.,.80,.52)*(.35*exp(-an*3.)+1.2*exp(-an*14.))+vec3(12.,10.5,8.)*sm(.040,.034,an));
 if(Wx.x>.01){float n=cl(u),n2=cl(u+(Mo.xy/(max(Mo.z,.1)+.2)-u)*.05),e=1.-Wx.x*1.06,a=sm(e-.13,e+.24,n),li=sat((n-n2)*5.+.5);vec3 cc=mix(CloD,CloL,sat(li*.85+.25*sm(.5,.9,n)-.35*a*Wx.x+.15));cc+=CloL*Mo.w*exp(-an*3.2)*(1.-a*.72)*1.4;
  if(Wx.z>0.){float bx=length(u-Bolt.xy);cc+=vec3(.62,.70,1.)*Wx.z*(1.6*exp(-bx*1.3)*(.35+n)+.18);}
  c=mix(c,cc,a);}
 if(Wx.z>.02&&Bolt.w>0.){vec2 q=u-Bolt.xy;float s=q.y*3.,x=q.x-(textureLod(Nz,vec2(s*.045+Bolt.z,.3),0.).a-.5)*.75-(textureLod(Nz,vec2(s*.21+Bolt.z,.6),0.).a-.5)*.16;float k=sm(1.4,.9,abs(q.y+.1));c+=vec3(.75,.82,1.)*Wx.z*Bolt.w*k*(exp(-abs(x)*170.)*16.+exp(-abs(x)*18.)*.9);}
 return c;}
`;

  /* ───────── the hall ───────── */
  const HALL_V = `#version 300 es
precision highp float; precision highp int;
layout(location=0) in vec3 p; layout(location=1) in vec4 n; layout(location=2) in vec4 la; layout(location=3) in vec4 lb;
uniform mat4 VP; uniform vec3 Lo,Hi; uniform float Sc[6]; uniform vec4 Pl; uniform float Ig[13];
out vec3 P,N,Li; flat out int M; flat out float R; out float Sd;
void main(){int id=gl_InstanceID+int(Pl.x);bool en=Pl.w>.5;int bay=en?7:id>>1;float s=!en&&(id&1)==1?-1.:1.;Sd=s;
 vec3 q=mix(Lo,Hi,p);q.x*=s;q.y+=float(bay)*5.2;N=n.xyz;N.x*=s;int b=bay+(en?1:2);vec4 a=la*la,c=lb*lb;
 Li=vec3(a.x*Sc[0]*Ig[b]+a.y*Sc[1]*Ig[b-1]+a.z*Sc[2]*Ig[b+1]+c.y*Sc[5]*.5*(Ig[b-2]+Ig[b+2]),a.w*Sc[3],c.x*Sc[4]);
 P=q;M=int(n.w*127.+.5);R=lb.z;gl_Position=VP*vec4(q.xy,q.z*Pl.y,1.);}`;

  const LIGHT = `
uniform vec3 Cam,MoonC,SkyC,SpC,OrC,Haze; uniform vec4 Sp,Or; uniform float Ig[13],Op,KG,Hz,Px; uniform sampler2D EnvK,EnvS; uniform vec2 EnS;
float igy(float y){float b=clamp(y/5.2-.5,-1.,6.)+2.;int i=int(b);return mix(Ig[i],Ig[i+1],fract(b));}
/* the two rows of candles run along the hall: how closely a mirrored look passes such a row */
float row(vec3 P,vec3 r,vec2 c,float ro){vec2 d=c-P.xz,q=r.xz;float l=length(q)+1e-4;q/=l;float al=dot(d,q),pd=d.x*q.y-d.y*q.x,w=ro*length(d)/l+.03;return al>0.?igy(P.y+r.y*al/l)*exp(-pd*pd/(w*w))*.12/w:0.;}
vec3 env(vec3 r,float lod){vec2 e=vec2(atan(r.x,r.y)/6.2831853+.5,acos(clamp(r.z,-1.,1.))/3.14159265);vec3 k=textureLod(EnvK,e,lod).rgb,s=textureLod(EnvS,e,lod).rgb;return k*k*EnS.x*KG*igy(18.)*vec3(1.1,.85,.6)+s*s*EnS.y*(MoonC*1.4+SkyC*Op*.35);}
`;
  const HALL_F = HEAD + SKY + LIGHT + `
in vec3 P,N,Li; flat in int M; flat in float R; in float Sd; out vec4 o; uniform sampler2D Win,Ros; uniform vec3 WinC,RosC; uniform vec4 Fr; /* floor: 1 = draw it as a mirror */
vec3 leather(float r){int i=int(r*9.99);return i==0?vec3(.20,.030,.025):i==1?vec3(.045,.085,.050):i==2?vec3(.030,.050,.125):i==3?vec3(.26,.150,.060):i==4?vec3(.115,.030,.075):i==5?vec3(.060,.038,.028):i==6?vec3(.030,.095,.100):i==7?vec3(.300,.215,.110):i==8?vec3(.150,.070,.030):vec3(.24,.060,.030);}
void main(){vec3 L=clamp(Li,0.,12.),V=Cam-P;float D=length(V);V/=D;vec3 n=normalize(N),a=abs(n);bool Z=a.z>=a.x&&a.z>=a.y,X=!Z&&a.x>a.y;vec2 uv=Z?P.xy:X?P.yz:P.xz;
 bool wood=M==9,book=M>=10;vec2 off=vec2(R*7.3,R*3.1);vec4 A=texture(Nz,uv*.17+(M>=9?off:vec2(0.))),F=texture(Nz,wood?uv*vec2(1.6,.16)+off:uv*.83+(book?off:vec2(0.)));vec4 W4=texture(Nz,wood?uv.yx*vec2(.12,.9)+off:M==1?uv*.37+T*.004:uv*2.7);vec3 pw=fwidth(P);vec2 fw=Z?pw.xy:X?pw.yz:pw.xz,ux=dFdx(uv),uy=dFdy(uv);
 float u0=(mod(P.y,5.2)-1.18)/2.84;vec3 wt=texture(Win,vec2(Sd>0.?1.-u0:u0,(P.z-4.75)/6.6)).rgb,rt=texture(Ros,vec2(P.x,P.z-10.2)/6.45+.5).rgb;
 vec3 al=vec3(.4),em=vec3(0.);float gl=.05,ro=.5,j=0.,tone=.5,bp=.55,metal=0.;
 if(M<=3){al=mix(vec3(.350,.268,.190),vec3(.560,.455,.340),A.r);al*=.78+.44*F.r;al=mix(al,vec3(.30,.285,.27),.55*sm(.58,.86,A.a));
  if(M==3){float v=P.z/.47,r=floor(v),u=(X?P.y:P.x)/.95+.5*mod(r,2.);vec2 e=vec2(fract(u),fract(v));float jx=min(e.x,1.-e.x)*.95,jz=min(e.y,1.-e.y)*.47;j=1.-sm(.004,.018+max(fw.x,fw.y),min(jx,jz));tone=h1(vec2(floor(u),r+floor(P.y/5.2)*7.));}
  else if(M==2){float s=asin(sat((P.z-7.9)/7.81))*7.81/.40,f=fract(s);j=(1.-sm(.0,.05+pw.z*1.6,min(f,1.-f)))*.55;tone=h1(vec2(floor(s),floor(P.y*1.3+h1(vec2(floor(s),3.))*4.)));gl=.03;}
  else if(M==0&&P.z<7.2){float f=fract(P.z/1.06+.31);j=(1.-sm(.002,.012+fw.y,min(f,1.-f)))*.5;tone=h1(vec2(floor(P.z/1.06+.31),floor(P.y)));gl=.09;ro=.42;}
  else if(M==1){al=mix(vec3(.43,.365,.295),vec3(.60,.525,.435),F.r)*(.86+.24*A.g);vec3 q=P-vec3(4.37*sign(P.x),round(P.y/5.2)*5.2,7.9);float c=length(q)/.62,f=fract(c);j=(1.-sm(.002,.022+length(pw)*1.3,min(f,1.-f)))*.75;tone=h1(vec2(floor(c),round(P.y/5.2)+sign(P.x)*3.));gl=.10;ro=.38;bp=.35;}
  al*=mix(.84,1.14,tone);al*=1.-.55*j;}
 else if(M==5||M==8){metal=M==5?1.:0.;al=M==5?vec3(.95,.66,.30)*(.72+.4*F.r):vec3(.018);gl=.5;ro=.25;bp=.12;}
 else if(wood){float g=sat(W4.b*.65+F.r*.5-.1);al=mix(vec3(.040,.018,.008),vec3(.205,.098,.044),g)*(.75+.5*A.r);gl=.34;ro=.27;bp=.25;}
 else if(book){al=leather(fract(R*13.7))*(.65+.7*F.r);float z=fract((P.z-.32)/.44857)*.44857,h=.26+.10*fract(R*5.3);if(X){float q=fract(R*41.),b=0.;b=sm(.004,.001,abs(z-.045)-.004)+sm(.004,.001,abs(z-.062)-.0015)+sm(.004,.001,abs(z-h+.05)-.004)+(q>.5?sm(.004,.001,abs(z-h*.62)-.003)+sm(.004,.001,abs(z-h*.40)-.003):0.);float pl=q<.45?sm(.004,.0,abs(z-h*.60)-.026):0.;al=mix(al,leather(fract(R*57.))*.8,pl);al=mix(al,vec3(.95,.62,.24),sat(b)*.75);metal=sat(b)*.55;}gl=.20;ro=.36;bp=.3;}
 else if(M==6){em=pow(wt,vec3(2.2))*WinC*(.55+.75*sm(5.,11.,P.z));al=vec3(.02);gl=.30;ro=.10;bp=.5;}
 else if(M==7){float r=length(vec2(P.x,P.z-10.2))/3.2;em=pow(rt,vec3(2.2))*RosC*(1.15-.35*r);al=vec3(.02);gl=.2;ro=.12;bp=.5;}
 float re=0.,cs=1.;
 if(M==4){vec2 q=P.xy;float ax=abs(q.x);vec2 k=vec2(q.x+q.y,q.x-q.y)*.7071/.92,c=floor(k),e=fract(k);float ch=mod(c.x+c.y,2.),jn=1.-sm(.003,.012+max(fw.x,fw.y),min(min(e.x,1.-e.x),min(e.y,1.-e.y))*.92);tone=h1(c);
  vec3 m1=mix(vec3(.030,.026,.034),vec3(.070,.060,.066),A.r),m2=mix(vec3(.17,.135,.10),vec3(.34,.285,.215),A.r);float ve=sm(.045,.0,abs(textureGrad(Nz,q*.21+tone*3.,ux*.21,uy*.21).a-.5));al=mix(m1,m2,ch)*(.8+.4*tone);al=mix(al,ch>.5?vec3(.10,.07,.05):vec3(.30,.25,.20),ve*.45);
  float aisle=sm(1.32,1.30,ax);al=mix(al,mix(vec3(.026,.030,.060),vec3(.050,.055,.10),A.a),aisle);jn*=1.-aisle;
  float w=max(pw.x,.004),wy=max(pw.y,.004);float br=sm(.030+w,.030,abs(ax-1.38))+sm(.012+w,.012,abs(ax-1.52));float ds=mod(q.y+.6,2.7);br+=sm(.062+w,.062,ax)*sm(0.,wy,ds)*sm(1.7+wy,1.7,ds);
  vec2 s=q-Or.xy;float r=length(s),th=atan(s.x,s.y);float st=0.;for(int i=0;i<2;i++){float f=abs(mod(th+(i==0?0.:.7854)+.7854,1.5708)-.7854);st=max(st,sm(.03,0.,r*sin(f)-(i==0?.30:.20)*(1.-r/(i==0?2.2:1.5)))*step(r,i==0?2.2:1.5));}float rg=sm(.03,.0,abs(r-2.42)-.035)+sm(.03,.0,abs(r-1.75)-.02);al=mix(al,vec3(.028,.030,.055),sm(2.46,2.44,r));cs=sm(.55,1.7,r)*.85+.15;br=mix(br,sat(st+rg),sm(2.5,2.46,r));
  br=sat(br);al=mix(al,vec3(.86,.58,.25)*(.7+.5*F.r),br);metal=br*.8;al*=1.-.6*jn;gl=.30;ro=.16;bp=.05+.05*ch;}
 vec2 gr=(vec2(W4.g,W4.a)-.5)*bp*exp(-D*.05);vec3 nb=normalize(n+(Z?vec3(gr,0.):X?vec3(0.,gr):vec3(gr.x,0.,gr.y)));
 vec3 Lc=normalize(vec3(-P.x*.65,.001,5.6-P.z)),Lm=normalize(vec3(P.x*.4+.1,0.,9.5-P.z));float ao=sat(.22+L.z*1.5);
 vec3 E=cs*warm(max(L.x*(1.+1.1*(dot(nb,Lc)-dot(n,Lc))),0.)*KG)+MoonC*max(L.y*(1.+.8*(dot(nb,Lm)-dot(n,Lm))),0.)+SkyC*L.z*Op;
 vec3 ls=Sp.xyz-P;float d2=dot(ls,ls);ls*=inversesqrt(d2);E+=SpC*Sp.w*5.*ao*(.18+.82*sat(dot(nb,ls)))/(.9+d2);
 vec3 lo=Or.xyz-P;float o2=dot(lo,lo);lo*=inversesqrt(o2);E+=OrC*Or.w*ao*(.25+.75*sat(dot(nb,lo)))/(1.5+o2);
 vec3 r=reflect(-V,nb);float fr=pow(1.-sat(dot(n,V)),5.);vec3 S=vec3(1.,.66,.33)*KG*(row(P,r,vec2(2.75,4.6),ro)+row(P,r,vec2(-2.75,4.6),ro)+.6*row(P,r,vec2(0.,7.4),ro*2.2))*sat(L.x*3.+.1);
 S+=SpC*Sp.w*pow(sat(dot(r,ls)),4./(ro*ro))*5./(.6+d2)+OrC*Or.w*pow(sat(dot(r,lo)),4./(ro*ro))*2./(2.+o2);
 vec3 col=al*E*(1.-metal*.75)+S*(gl+(1.-gl)*fr*.6)*(metal>0.?mix(vec3(1.),al*1.8,metal):vec3(1.))+em;if(M==5)col+=al*env(r,2.)*.55*sat(.3+L.x*2.);
 if(M==1)col+=al*vec3(1.,.74,.36)*Op*.035*(1.+6.*pow(sat(W4.r-.60)*2.4,2.));
 float hz=1.-exp(-max(D-3.,0.)*Hz);
 if(M==2){vec2 bu=P.xy+P.z*vec2(.35,.62);float bl=log2(D*Px*130.);vec4 bA=textureLod(Nz,bu*.17,max(bl,0.)),bF=textureLod(Nz,bu*.83,max(bl+2.29,0.));float q=Op*44.-length(P.xy-Or.xy)-(15.-P.z)*.9+(bA.r-.5)*7.+(bF.r-.5)*2.,k=sat(q*.42);vec3 sk=sky(-V);col=mix(mix(col,Haze,hz),sk,k)+vec3(3.4,1.75,.55)*exp(-q*q*1.6)*step(.001,Op)*step(Op,.999)*(.35+1.3*bF.g);}
 else col=mix(col,Haze*(M==6||M==7?.3:1.),hz*(M==6||M==7?.35:1.));
 if(M==4){re=(.055+.80*pow(1.-sat(dot(n,V)),4.))*(1.-.35*A.r)*Fr.x;col*=1.;}
 o=vec4(col,M==4?re:1.);}`;

  /* ───────── the brass armillary ───────── */
  const ARM_V = `#version 300 es
precision highp float; precision highp int; layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec3 t;
uniform mat4 VP; uniform mat3 Gm[6]; uniform vec4 Or; uniform float Rs,Fz; out vec3 P,N,Q; out vec2 uv; flat out int K; flat out float Bd;
void main(){K=int(t.z)%8;Bd=float(int(t.z)/8);Q=p;vec3 q=Gm[K]*p;P=Or.xyz+q*Rs;N=Gm[K]*n;uv=t.xy;gl_Position=VP*vec4(P.xy,P.z*Fz,1.);}`;
  const ARM_F = HEAD + LIGHT + `
in vec3 P,N,Q; in vec2 uv; flat in int K; flat in float Bd; out vec4 o; uniform sampler2D Eng; uniform vec4 Mo;
void main(){vec3 V=normalize(Cam-P),n=normalize(N);float D=length(Cam-P);float e=texture(Eng,vec2(uv.x,(Bd+1.-clamp(uv.y,.02,.98))/4.)).r;vec4 F=texture(Nz,uv*vec2(5.,.6)),A=texture(Nz,uv*vec2(1.,.2)+.3);
 if(K==5){vec2 su=vec2(P.x*.8+P.y*.6,P.y*.8-P.x*.6+P.z*1.3);vec4 s1=textureLod(Nz,su*.31,1.),s2=textureLod(Nz,su*1.7+.4,1.);float ve=sm(.05,.0,abs(s1.a-.5));vec3 al=mix(vec3(.40,.345,.29),vec3(.60,.54,.46),s1.r)*(.78+.44*s2.r);al=mix(al,vec3(.30,.24,.19),ve*.55);float hz=1.-exp(-max(D-3.,0.)*Hz);vec3 E=warm(.55+.45*n.z)*KG*igy(P.y)*.8+MoonC*.25+SkyC*Op*.35*sat(n.z+.3);vec3 l=Or.xyz-P;float l2=dot(l,l);E+=OrC*Or.w*sat(dot(n,l)/sqrt(l2)*.8+.2)/(1.+l2)*1.4;o=vec4(mix(al*E*(.45+.55*sm(0.,.5,P.z))*.62,Haze,hz),1.);return;}
 if(K==3){float f=pow(1.-sat(dot(n,V)),2.);vec3 c=mix(vec3(9.,6.2,3.0),vec3(3.6,1.6,.45),f)*Or.w*.60;float s=textureLod(Nz,Q.xz*2.2+vec2(T*.03,Q.y),max(log2(D*Px*1300.),0.)).r;c*=.6+.8*s;c+=vec3(.02,.03,.06)+env(reflect(-V,n),0.)*(.08+.6*f);o=vec4(c,1.);return;}
 bool face=Bd<3.5;float en=face&&uv.y>.01&&uv.y<.99?1.-e:0.;vec3 nb=normalize(n+vec3(F.r-.5,F.g-.5,F.b-.5)*.05);vec3 r=reflect(-V,nb),base=mix(vec3(1.,.605,.215),vec3(.72,.375,.115),A.r*.75);
 vec3 e1=env(r,.8),e2=env(n,4.5);float l1=dot(e1,vec3(.40,.45,.15)),l2=dot(e2,vec3(.40,.45,.15));vec3 c=base*(l1*l1*1.7+l1*.16+l2*.12)+e1*vec3(.02,.03,.05);
 c+=base*vec3(1.,.88,.66)*KG*(row(P,r,vec2(2.75,4.4),.10)+row(P,r,vec2(-2.75,4.4),.10)+.35*row(P,r,vec2(0.,7.2),.34))*1.25;vec3 lo=Or.xyz-P;float o2=dot(lo,lo);lo*=inversesqrt(o2+1e-4);c+=base*OrC*Or.w*(.5*sat(dot(nb,lo)*.7+.3)+1.8*pow(sat(dot(r,lo)),14.))/(1.2+o2);
 vec3 ls=Sp.xyz-P;float d2=dot(ls,ls);ls*=inversesqrt(d2);c+=base*SpC*Sp.w*3.*(.30*sat(dot(nb,ls))+2.*pow(sat(dot(r,ls)),22.))/(.8+d2);
 vec3 lk=normalize(vec3(sign(n.x+.01)*2.75,-6.,-1.2));c+=base*vec3(1.,.68,.36)*KG*igy(P.y-6.)*1.3*pow(sat(dot(r,lk)),40.);
 c*=1.-.78*en;c*=.55+.45*sat(length(Q)*1.15-.05);c=mix(c,Haze,1.-exp(-max(D-3.,0.)*Hz));o=vec4(c,1.);}`;

  /* ───────── candles: wax, flame, glow ───────── */
  const WAX_V = `#version 300 es
precision highp float; layout(location=0) in vec4 p; layout(location=1) in vec3 n; layout(location=4) in vec4 c; layout(location=5) in vec4 e;
uniform mat4 VP; uniform float Fz,T,Ig[13]; out vec3 P,N; out float H; out float I;
void main(){float g=Ig[int(e.w)+2];vec3 q=p.xyz*vec3(e.x,e.x,e.y);vec3 b=c.xyz;float fl=e.z;b.z+=fl*(sin(T*.7+c.w*6.28)*.07-.35*(1.-sat01(g)));P=b+q;N=n;H=(1.-p.z)*e.y;I=g;gl_Position=VP*vec4(P.xy,P.z*Fz,1.);}`.replace('sat01(g)', 'clamp(g,0.,1.)');
  const WAX_F = HEAD + LIGHT + `in vec3 P,N; in float H,I; out vec4 o; void main(){vec3 n=normalize(N),V=normalize(Cam-P);float D=length(Cam-P);vec3 wax=vec3(.96,.86,.68);vec3 c=wax*(vec3(1.,.66,.34)*1.15*(.10+.16*I)*KG*(.7+.5*sat(n.z+.5))*igy(P.y)+MoonC*(.10+.10*n.x)+SkyC*Op*.10*sat(n.z+.4));
 c+=(vec3(1.,.60,.25)*1.9*exp(-H*13.)+vec3(1.,.50,.20)*.30*exp(-H*3.6))*(.5+.5*KG)*I;vec3 ls=Sp.xyz-P;float d2=dot(ls,ls);c+=wax*SpC*Sp.w*3.*sat(dot(n,ls)/sqrt(d2)*.7+.3)/(.8+d2);c=mix(c,Haze,1.-exp(-max(D-3.,0.)*Hz));o=vec4(c,1.);}`;
  const FLAME_V = `#version 300 es
precision highp float; precision highp int; layout(location=4) in vec4 c; layout(location=5) in vec4 e;
uniform mat4 VP; uniform vec3 Cam; uniform float Fz,T,Ig[13],Halo; uniform vec2 Wv; out vec2 q; out float I,Le,S;
void main(){vec2 k=vec2(gl_VertexID&1,gl_VertexID>>1);float g=Ig[int(e.w)+2],id=c.w*91.;vec3 b=c.xyz;b.z+=e.z*(sin(T*.7+c.w*6.28)*.07-.35*(1.-clamp(g,0.,1.)))+e.y;
 float f=.86+.14*sin(T*11.+id)*sin(T*7.3+id*1.7)+.05*sin(T*23.+id);vec3 d=Cam-vec3(b.xy,b.z*Fz);float D=length(d);vec3 r=normalize(vec3(d.y,-d.x,0.)),up=vec3(0.,0.,1.);
 float wind=length(Wv);vec3 le=vec3(Wv*.0125/(1.+wind*.022)+vec2(sin(T*3.1+id),cos(T*2.3+id*1.3))*(.012+wind*.0009),0.);Le=dot(le,r);I=g*f;S=wind;
 vec3 P;if(Halo>.5){q=k*2.-1.;P=b+up*.10+(r*q.x+up*q.y)*Halo;}else{q=vec2(k.x*2.-1.,k.y);float h=.35*f*(.55+.45*g)*(1.-.25*sat01(wind*.03));P=b+r*q.x*.150+up*(q.y*1.22-.10)*h+le*q.y*q.y*1.3;}
 gl_Position=VP*vec4(P.xy,P.z*Fz,1.);if(Halo<.5)gl_Position.z-=.002*gl_Position.w;}`.replace('sat01(wind*.03)', 'clamp(wind*.03,0.,1.)');
  const FLAME_F = HEAD + `in vec2 q; in float I,Le,S; out vec4 o; uniform float Halo,KG,Hg; void main(){if(Halo>.5){float d=length(q);float a=pow(sat(1.-d),2.6)+.5*exp(-d*d*22.)*sat(1.-d);o=vec4(vec3(1.,.50,.17)*a*I*Hg*KG,0.);return;}
 float y=q.y*1.22-.10,x=q.x/.62;y=clamp(y,0.,1.12);float w=.60*pow(y,.42)*pow(max(1.04-y,0.),.75)*1.25;float d=abs(x)/max(w,.001);float b=sm(1.,.35,d)*sm(-.02,.06,q.y*1.22-.10);float co=sm(.95,.0,d)*sm(.0,.25,y)*sm(1.05,.45,y);
 vec3 c=mix(vec3(1.,.30,.05),vec3(1.,.74,.36),co)*b*(2.2+9.*co);c+=vec3(.10,.22,1.)*b*exp(-y*13.)*1.4;c*=1.-.75*exp(-sq(x*7.)-sq((y-.10)*9.));o=vec4(c*I*(.6+.4*KG),0.);}`;

  /* ───────── light beams from the windows ───────── */
  const BEAM_V = `#version 300 es
precision highp float; precision highp int; uniform mat4 VP; uniform vec3 Bd; uniform float First; out vec3 q; flat out float I;
void main(){vec2 k=vec2(gl_VertexID&1,gl_VertexID>>1);int i=gl_InstanceID,b=i/6+int(First),s=i%6;float y=(float(b)+.5)*5.2+(float(s)/5.-.5)*2.1;vec3 a=vec3(4.75,y,mix(5.2,10.9-abs(float(s)/5.-.5)*3.2,k.x));vec3 P=a+Bd*k.y*13.;q=vec3(k,float(i));I=float(s);gl_Position=VP*vec4(P,1.);}`;
  const BEAM_F = HEAD + `in vec3 q; flat in float I; out vec4 o; uniform vec3 BeC; void main(){float st=textureLod(Nz,vec2(q.x*.35+q.z*.137,q.z*.31+T*.002),0.).r;float du=textureLod(Nz,vec2(q.x*.8-T*.010,q.y*1.4+q.z*.21+T*.006),0.).a;float a=sm(0.,.55,q.x)*sm(1.,.62,q.x)*sm(0.,.03,q.y)*pow(sat(1.-q.y),1.8)*sm(.30,.85,st)*(.45+.95*du);o=vec4(BeC*a,0.);}`;

  /* ───────── cloud under the vault, lit by the sky above and the candles below ───────── */
  const WISP_V = `#version 300 es
precision highp float; precision highp int; uniform mat4 VP; uniform vec3 Cam,CamR,CamU; uniform float T,Fz; uniform vec2 Wv; uniform vec4 Ws; out vec2 q; flat out vec3 k; out vec3 P;
float h(float x){return fract(sin(x*127.1)*43758.5453);}
void main(){float i=float(gl_InstanceID);vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;float y=mod(h(i)*40.+T*(.10+Wv.y*.02),40.)-1.;vec3 b=vec3((h(i+31.)-.5)*7.6+sin(T*.05+i)*.4,y,Ws.x+(h(i+77.)-.5)*Ws.y);float s=Ws.z*(.65+.8*h(i+9.));P=b+(CamR*c.x*1.75+CamU*c.y*.62)*s;q=c;k=vec3(h(i+5.),h(i+6.),sat1(y));gl_Position=VP*vec4(P,1.);}`.replace('sat1(y)', 'smoothstep(-1.,2.,y)*smoothstep(39.,34.,y)');
  const WISP_F = HEAD + LIGHT + `in vec2 q; flat in vec3 k; in vec3 P; out vec4 o; uniform vec4 Ws; void main(){float n=textureLod(Nz,q*vec2(.13,.075)+k.xy+vec2(T*.003,0.),0.).r,m=textureLod(Nz,q*vec2(.33,.20)+k.yx-vec2(T*.005,0.),0.).a;float d=1.-dot(q,q);float a=sat(d)*sm(.30,.95,n*.62+m*.48+d*.18)*Ws.w*k.z*sm(1.,4.5,length(Cam-P));
 vec3 c=SkyC*(.20+.45*sat(q.y*.5+.5))*(.7+.6*m)+warm(.10*KG*igy(P.y))*(1.1-.5*q.y)+MoonC*.05;o=vec4(c*a,a);}`;

  /* ───────── rain and snow that fall from the vault and vanish above you ───────── */
  const FALL_V = `#version 300 es
precision highp float; precision highp int; uniform mat4 VP; uniform vec3 Cam,CamR; uniform float T,Snow,Fz; uniform vec2 Wv; out vec2 q; out float A;
float h(float x){return fract(sin(x*91.345)*47453.5453);}
void main(){float i=float(gl_InstanceID);vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1);float a=h(i),b=h(i+.37),d=h(i+.71),v=Snow>.5?.13+.07*d:1.15+.5*d;float f=fract(b+T*v);float z=mix(14.2,6.4+1.2*d,f);vec3 P=vec3((a-.5)*8.4,Cam.y+.6+d*d*24.,z);P.xy+=Wv*(Snow>.5?.10:.022)*(f-.5)*8.;
 if(Snow>.5){P.x+=sin(T*1.1+i)*.25;P.y+=cos(T*.9+i*1.7)*.2;float s=.022+.026*b;P+=CamR*(c.x-.5)*s*2.+vec3(0.,0.,1.)*(c.y-.5)*s*2.;}
 else{vec3 dr=normalize(vec3(Wv*.045,-1.));P+=CamR*(c.x-.5)*max(.012,length(P-Cam)*.0013)-dr*(c.y-.5)*(.50+.40*a);}
 q=c*2.-1.;A=sm1(f)*(1.-.55*d);gl_Position=VP*vec4(P,1.);}`.replace('sm1(f)', 'smoothstep(0.,.10,f)*(1.-smoothstep(.55,1.,f))');
  const FALL_F = HEAD + `in vec2 q; in float A; out vec4 o; uniform float Snow; uniform vec3 FaC; void main(){float a=Snow>.5?exp(-dot(q,q)*3.2)*sm(1.,.6,length(q)):sat(1.-q.x*q.x)*sat(1.-abs(q.y))*sat(1.35-abs(q.y));o=vec4(FaC*a*A,0.);}`;

  /* ───────── the spark, its tail, the burst from the orb, dust in the air ───────── */
  const SPARK_V = `#version 300 es
precision highp float; precision highp int; uniform mat4 VP; uniform vec3 Cam,CamR,CamU,Pt[48]; uniform vec4 Tm; /* start and end of the flight, time, 0 tail / 1 burst / 2 dust / 3 head / 4 glow of the orb */ uniform float Cnt,T,Px; uniform vec4 Or; out vec2 q; out vec4 C;
float h(float x){return fract(sin(x*78.233)*43758.5453);} vec3 pt(float u){float f=clamp(u,0.,1.)*47.;int i=int(min(f,46.));vec3 a=Pt[max(i-1,0)],b=Pt[i],c=Pt[i+1],d=Pt[min(i+2,47)];float t=f-float(i);return .5*((2.*b)+(c-a)*t+(2.*a-5.*b+4.*c-d)*t*t+(3.*b-a-3.*c+d)*t*t*t);}
void main(){float i=float(gl_InstanceID);q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vec3 P,r=vec3(h(i)-.5,h(i+.31)-.5,h(i+.62)-.5);float s=0.;C=vec4(0.);int m=int(Tm.w);
 if(m==0){float b=(i+h(i+.9))/Cnt,tb=mix(Tm.x,Tm.y,b),a=Tm.z-tb,L=.55+1.1*h(i+.5);if(a>0.&&a<L){float k=a/L;P=pt(b)+r*(.10+1.15*a)*(.4+h(i+.8))+vec3(0.,0.,-.55*a*a);float tw=.55+.45*sin(T*31.+i*2.4);s=(.010+.020*h(i+.2))*(1.-.6*k);C=vec4(mix(vec3(1.,.86,.55),vec3(1.,.34,.08),sqrt(k)),(1.-k)*(1.-k)*tw*9.);}}
 else if(m==1){float a=Tm.z-Tm.y,L=.8+1.5*h(i+.5);if(a>0.&&a<L){float k=a/L;vec3 d=normalize(r+vec3(0.,-.1,.12));P=Or.xyz+d*(1.-exp(-a*2.6))*(1.4+4.4*h(i+.7))+vec3(0.,0.,-.5*a*a);s=(.014+.024*h(i+.2))*(1.-.5*k);C=vec4(mix(vec3(1.,.88,.6),vec3(1.,.40,.10),k),(1.-k)*(1.-k)*(.5+.5*sin(T*27.+i))*8.);}}
 else if(m==2){vec3 b=vec3(8.,16.,8.);vec3 g=vec3(h(i+.11),h(i+.42),h(i+.83))*b+vec3(sin(T*.13+i),T*.05,cos(T*.11+i*1.3)*.5);P=vec3(-4.,Cam.y+.8,.3)+mod(g-vec3(0.,Cam.y,0.),b);s=.006+.008*h(i+.6);C=vec4(1.,.70,.38,.55*(.4+.6*sin(T*.9+i*3.)));}
 else if(m==4){P=Or.xyz;s=1.5;C=vec4(1.,.66,.32,Cnt);}
 else{P=pt((Tm.z-Tm.x)/(Tm.y-Tm.x));s=.55*Cnt;C=vec4(1.,.80,.45,Cnt);}
 float D=length(Cam-P);s=max(s,D*Px*.7);P+=(CamR*q.x+CamU*q.y)*s*(m>=3?1.:2.2);gl_Position=C.a>.0005?VP*vec4(P,1.):vec4(2.,2.,2.,1.);}`;
  const SPARK_F = HEAD + `in vec2 q; in vec4 C; out vec4 o; uniform vec4 Tm; void main(){float d=length(q);if(Tm.w>3.5){o=vec4(C.rgb*C.a*(exp(-d*d*9.)*.30+exp(-d*d*50.)*.8+.10*sat(1.-d))*sat(1.-d),0.);return;}if(Tm.w>2.5){float c=exp(-d*d*260.)*30.+exp(-d*9.)*2.6*sat(1.-d),g=(exp(-abs(q.x)*70.)*exp(-abs(q.y)*5.)+exp(-abs(q.y)*70.)*exp(-abs(q.x)*5.))*4.*sat(1.-d);vec2 e=vec2(q.x+q.y,q.x-q.y)*.7071;g+=(exp(-abs(e.x)*90.)*exp(-abs(e.y)*9.)+exp(-abs(e.y)*90.)*exp(-abs(e.x)*9.))*1.6*sat(1.-d);o=vec4(C.rgb*(c+g)*C.a,0.);return;}
 float a=exp(-d*d*7.)*sm(1.,.7,d);o=vec4(C.rgb*a*C.a,0.);}`;

  /* ───────── the lettering: first a line of light around each letter, then molten gold ───────── */
  const MARK_V = `#version 300 es
precision highp float; precision highp int; uniform vec4 Bx[2],Tx[2]; out vec2 uv; out vec2 lc; void main(){int i=gl_InstanceID;vec2 k=vec2(gl_VertexID&1,gl_VertexID>>1);vec4 b=Bx[i],t=Tx[i];uv=vec2(mix(t.x,t.z,k.x),mix(t.y,t.w,k.y));lc=k;gl_Position=vec4(mix(b.x,b.z,k.x),mix(b.y,b.w,k.y),0.,1.);}`;
  const MARK_F = HEAD + `in vec2 uv,lc; out vec4 o; uniform sampler2D Lt,EnvK; uniform vec2 Lp; uniform vec4 Mk; /* time of writing, strength, 1 = glow only, tilt */
float ds(vec2 u){return (textureLod(Lt,u,0.).r*255.-128.)/127.*120.;}
void main(){vec4 t=textureLod(Lt,uv,0.);float d=ds(uv),w=max(fwidth(d),.6),to=t.g*1.25,tf=t.b*1.25,m=Mk.x;vec2 g=vec2(ds(uv+vec2(Lp.x,0.))-ds(uv-vec2(Lp.x,0.)),ds(uv-vec2(0.,Lp.y))-ds(uv+vec2(0.,Lp.y)))/(2.*3.53);
 float a=m-to,li=step(0.,a),line=exp(-sq(d/(5.+w)))*li*(.35+2.6*exp(-a*3.2))*(1.-.8*sm(1.35,1.9,m)),head=li*exp(-sq(d/11.))*exp(-a*26.)*22.;
 float n=textureLod(Nz,lc*vec2(2.6,.9)+uv.y,0.).r,f=sm(0.,.30,m-tf-.10-(n-.5)*.22-(1.-lc.y)*.02),in_=sm(-w*.5,w*.5,d);
 float ht=sat(d/62.),sl=(1.-ht)*sm(0.,6.,d);vec3 nn=normalize(vec3(-g*sl*1.35,.62));vec3 r=reflect(vec3(0.,0.,-1.),nn);r=normalize(vec3(r.x+Mk.w*.35,.35+r.z,r.y+.12));
 float v=lc.y;vec3 face=mix(vec3(.62,.335,.085),vec3(1.,.74,.33),sm(.34,.60,v));face=mix(face,vec3(1.,.92,.68),sm(.58,.82,v)*.85);face=mix(face,vec3(.98,.70,.29),sm(.36,.18,v)*.8);
 float li2=dot(nn,normalize(vec3(-.42+Mk.w*.35,.78,.50)));vec3 gold=face*(.50+.78*li2)+vec3(1.,.93,.72)*(pow(sat(li2),10.)*.95+pow(sat(dot(nn,normalize(vec3(.55+Mk.w*.3,.25,.62)))),30.)*.35);gold=mix(gold,vec3(.24,.105,.025),sm(.10,-.75,li2)*.75);
 gold+=vec3(1.,.95,.80)*pow(sat(1.-abs(lc.x*1.3-lc.y*.25-Mk.w*1.6-.15)*4.5),3.)*.40;
 float hot=exp(-max(m-tf-.12,0.)*2.8);gold+=vec3(2.6,.95,.22)*hot*f;
 vec3 lc_=vec3(1.,.72,.34);if(Mk.z>.5){float au=exp(-max(-d,0.)/34.)*step(d,60.)*.10*sm(.2,1.1,m-to);o=vec4((lc_*(line*.9+head)+gold*in_*f*.34+vec3(1.,.52,.18)*au)*Mk.y,0.);}
 else{float al=max(in_*f,sat(line*.55+head*.05));float sh=sm(-74.,6.,d)*.55*sm(0.,.6,m-tf);vec3 c=mix(lc_*(line*1.3+head),gold+lc_*line*.8,in_*f);c=c*(1.+c*.12)/(1.+c*.55);c=pow(max(c*1.18,0.),vec3(.4545));al=sat(al)*Mk.y;sh*=(1.-al)*Mk.y;o=vec4(c*al,al+sh);}}`;
  const DROP_V = `#version 300 es
precision highp float; precision highp int; uniform sampler2D Pnt; uniform vec4 Bx[2],Tx[2],Mk; uniform vec2 As; uniform float T; out vec2 q; out vec4 C; float h(float x){return fract(sin(x*51.17)*43758.5453);}
void main(){int i=gl_InstanceID;vec4 d=texelFetch(Pnt,ivec2(i,0),0);int s=int(d.x+.5);q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;float a=Mk.x-d.w,L=.5+.9*h(float(i)),k=a/L;vec4 b=Bx[s];vec2 P=vec2(mix(b.x,b.z,d.y),mix(b.y,b.w,d.z));
 if(a<0.||a>L){gl_Position=vec4(2.,2.,2.,1.);C=vec4(0.);return;}vec2 v=(vec2(h(float(i)+.3),h(float(i)+.6))-.5)*vec2(.30,.24)+vec2(0.,.05);P+=(v*a+vec2(0.,-.34)*a*a)*vec2(1.,As.x)*As.y;float z=(.0035+.004*h(float(i)+.8))*(1.-.5*k);P+=q*z*vec2(1.,As.x)*2.;C=vec4(mix(vec3(1.,.86,.55),vec3(1.,.36,.09),k),(1.-k)*(1.-k)*10.*(.6+.4*sin(T*33.+float(i)))*Mk.y);gl_Position=vec4(P,0.,1.);}`;

  /* ───────── glow, exposure, film curve ───────── */
  const DOWN = HEAD + `in vec2 uv; out vec4 o; uniform sampler2D t; uniform vec2 px; uniform float knee; void main(){vec3 c=vec3(0.);for(int i=0;i<4;i++){vec2 d=vec2(i&1,i>>1)*2.-1.;vec3 s=textureLod(t,uv+d*px*.5,0.).rgb;if(knee>0.){s=min(s,vec3(24.));float l=max(s.r,max(s.g,s.b));s*=max(l-knee,0.)/max(l,1e-4)*.85+.03;}c+=s;}o=vec4(c*.25,1.);}`;
  const UP = HEAD + `in vec2 uv; out vec4 o; uniform sampler2D t; uniform vec2 px; uniform float k; void main(){vec3 c=textureLod(t,uv,0.).rgb*4.;for(int i=0;i<4;i++){vec2 d=vec2(i&1,i>>1)*2.-1.;c+=textureLod(t,uv+d*px,0.).rgb;}vec2 e=px*1.6;c+=(textureLod(t,uv+vec2(e.x,0.),0.).rgb+textureLod(t,uv-vec2(e.x,0.),0.).rgb+textureLod(t,uv+vec2(0.,e.y),0.).rgb+textureLod(t,uv-vec2(0.,e.y),0.).rgb)*2.;o=vec4(c/16.*k,1.);}`;
  const FINISH = HEAD + `in vec2 uv; out vec4 o; uniform sampler2D t,b; uniform vec2 R; uniform float E,Bl,Vg,Gr,Fade; uniform vec4 Sh; vec3 film(vec3 x){return sat((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14));}
void main(){vec3 s=textureLod(t,uv,0.).rgb,g=textureLod(b,uv,0.).rgb*Bl;vec2 q=(uv-.5)*vec2(min(1.,R.x/R.y*1.25),1.);float v=1.-Vg*sm(.22,.80,length(q));vec3 c=(s+g)*E*v;c*=1.-Sh.z*exp(-sq((uv.y-Sh.x)/Sh.y));c=film(c);float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,1.10);c=pow(max(c,0.),vec3(1./2.2));float n=h1(gl_FragCoord.xy+fract(T)*71.)-.5;c+=n*(Gr*(1.-.6*l)+1./255.);o=vec4(sat(c)*Fade,1.);}`;

  W.SHADERS = { noise: [QUAD, NOISE], hall: [HALL_V, HALL_F], arm: [ARM_V, ARM_F], wax: [WAX_V, WAX_F], flame: [FLAME_V, FLAME_F], beam: [BEAM_V, BEAM_F], wisp: [WISP_V, WISP_F], fall: [FALL_V, FALL_F], spark: [SPARK_V, SPARK_F], mark: [MARK_V, MARK_F], drop: [DROP_V, SPARK_F], down: [QUAD, DOWN], up: [QUAD, UP], finish: [QUAD, FINISH] };
})();

/* ================================================================ 2  STAINED GLASS AND ENGRAVING, drawn in code */
/* Pictures drawn by code: stained glass, the compass-rose window, the engraving on the brass, and the weather signs that both the hall and the app use. */
(() => {
  'use strict';
  const TAU = Math.PI * 2, W = window.Spell = window.Spell || {};
  /* weather signs as line drawings in a box of 100 x 100 */
  const cloud = 'M27 60C15 60 9 52 9 44S17 29 28 30C31 18 41 12 52 13 64 13 73 21 75 31 86 30 93 37 93 46S86 60 76 60Z M36 44C36 37 42 33 48 35 M58 30C64 28 70 32 70 38';
  W.SIGN = {
    sun: (() => { let d = 'M50 33A17 17 0 1 1 49.9 33Z'; for (let k = 0; k < 12; k++) { const a = k * TAU / 12, c = Math.cos(a), s = Math.sin(a), p = (r, o = 0) => `${(50 + c * r - s * o).toFixed(1)} ${(50 + s * r + c * o).toFixed(1)}`; d += k % 2 ? `M${p(23)}Q${p(29, 5)} ${p(33)}T${p(42)}` : `M${p(23, -4)}L${p(45)}L${p(23, 4)}`; } return d; })(),
    moon: 'M60 12A39 39 0 1 0 87 67 33 33 0 0 1 60 12Z M76 20L78.5 27.5 86 30 78.5 32.5 76 40 73.5 32.5 66 30 73.5 27.5Z',
    few: 'M66 12A19 19 0 1 0 85 36 M27 82C15 82 9 74 9 66S17 51 28 52C31 40 41 34 52 35 64 35 73 43 75 53 86 52 93 59 93 68S86 82 76 82Z',
    cloud: cloud.replace(/(\d+(?:\.\d+)?) (\d+(?:\.\d+)?)/g, (m, x, y) => `${x} ${+y + 14}`),
    rain: cloud + 'M28 70L22 86 M45 70L36 94 M62 70L56 86 M78 70L70 92',
    storm: cloud + 'M54 62L41 78H54L44 96 M27 70L22 82 M76 70L70 82',
    snow: cloud + 'M27 70V86 M20 74L34 82 M34 74L20 82 M51 76V92 M44 80L58 88 M58 80L44 88 M75 70V86 M68 74L82 82 M82 74L68 82',
    fog: 'M12 28Q24 20 36 28T60 28 84 28 M20 44Q32 36 44 44T68 44 90 44 M10 60Q22 52 34 60T58 60 82 60 M22 76Q34 68 46 76T70 76 88 76',
    wind: 'M8 38H60C76 38 78 15 62 15 52 15 49 26 57 29 M8 53H76C95 53 96 82 77 82 65 82 63 69 72 66 M8 68H42C55 68 55 88 43 88 36 88 34 81 39 78',
    star: 'M50 8L57 43 92 50 57 57 50 92 43 57 8 50 43 43Z',
    plane: 'M50 8C54 8 56 14 56 24V36L92 58V66L56 55V76L67 85V91L50 86 33 91V85L44 76V55L8 66V58L44 36V24C44 14 46 8 50 8Z'
  };
  const sign = (c, name, x, y, r, w, fill) => { c.save(); c.translate(x - r, y - r); c.scale(r / 50, r / 50); const p = new Path2D(W.SIGN[name]); c.lineWidth = w * 50 / r; c.lineJoin = c.lineCap = 'round'; if (fill) c.fill(p); c.stroke(p); c.restore(); };
  const rng = s => () => (s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0, (s ^ s >>> 13) >>> 0) / 4294967296;
  const make = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const glass = (r, base, v = .16) => { const k = 1 - v + 2 * v * r(); return `rgb(${base.map(b => Math.min(255, b * k) | 0)})`; };
  const RUBY = [168, 22, 34], COBALT = [24, 58, 168], AMBER = [238, 168, 52], SEA = [30, 128, 120], PALE = [150, 182, 214], MILK = [226, 224, 200], PLUM = [92, 34, 120];

  /* one tall window: two lights with a wheel above them. 2.84 m x 6.6 m of the wall */
  W.drawWindow = () => {
    const S = 172, w = 2.84 * S | 0, h = 6.6 * S | 0, cv = make(w, h), c = cv.getContext('2d'), r = rng(11), X = m => m * S, Y = z => h - (z - 4.75) * S;      // m: metres from the left edge, z: height in the hall
    c.fillStyle = '#0a0f1e'; c.fillRect(0, 0, w, h); c.lineJoin = 'round';
    const dw = X(.205), dh = X(.30); for (let j = -1; j < h / dh * 2 + 2; j++) for (let i = -1; i < w / dw + 2; i++) { const x = (i + (j % 2 ? .5 : 0)) * dw, y = j * dh / 2; c.fillStyle = glass(r, r() < .05 ? AMBER : r() < .07 ? SEA : PALE, .20); c.beginPath(); c.moveTo(x, y - dh / 2); c.lineTo(x + dw / 2, y); c.lineTo(x, y + dh / 2); c.lineTo(x - dw / 2, y); c.closePath(); c.fill(); c.strokeStyle = '#05060b'; c.lineWidth = 3; c.stroke(); }
    for (const [a, b, s1, s2] of [[.20, 1.42, 'moon', 'rain'], [1.42, 2.64, 'sun', 'wind']]) {
      for (const x of [a + .05, b - .20]) for (let z = 5.0, k = 0; z < 8.0; z += .245, k++) { c.fillStyle = glass(r, k % 2 ? RUBY : COBALT, .22); c.fillRect(X(x), Y(z + .23), X(.15), X(.225)); c.strokeStyle = '#05060b'; c.lineWidth = 4; c.strokeRect(X(x), Y(z + .23), X(.15), X(.23)); c.fillStyle = glass(r, AMBER); c.beginPath(); c.arc(X(x + .075), Y(z + .115), X(.028), 0, TAU); c.fill(); }
      for (const [z, sg, bg] of [[7.35, s1, COBALT], [5.85, s2, RUBY]]) {
        const x = X((a + b) / 2), y = Y(z), R = X(.37); c.fillStyle = glass(r, AMBER, .1); c.beginPath(); c.arc(x, y, R, 0, TAU); c.fill(); c.strokeStyle = '#05060b'; c.lineWidth = 7; c.stroke(); c.lineWidth = 3; for (let k = 0; k < 16; k++) { c.beginPath(); c.moveTo(x + Math.cos(k * TAU / 16) * R * .80, y + Math.sin(k * TAU / 16) * R * .80); c.lineTo(x + Math.cos(k * TAU / 16) * R, y + Math.sin(k * TAU / 16) * R); c.stroke(); }
        c.fillStyle = glass(r, bg, .05); c.beginPath(); c.arc(x, y, R * .80, 0, TAU); c.fill(); c.lineWidth = 5; c.stroke(); c.fillStyle = c.strokeStyle = 'rgb(250,226,160)'; sign(c, sg, x, y, R * .60, 5, sg === 'moon');
      }
    }
    const cx = X(1.42), cy = Y(8.35 + 1.42), q = X(.56); for (let k = 0; k < 6; k++) { c.fillStyle = glass(r, k % 2 ? COBALT : RUBY, .1); c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, q, (k - .5) * TAU / 6 - TAU / 4, (k + .5) * TAU / 6 - TAU / 4); c.closePath(); c.fill(); c.strokeStyle = '#05060b'; c.lineWidth = 5; c.stroke(); } c.fillStyle = glass(r, AMBER); c.beginPath(); c.arc(cx, cy, q * .26, 0, TAU); c.fill(); c.stroke();
    return cv;
  };
  /* the great rose window: a compass card in glass, 36 lights around it, north marked */
  W.drawRose = () => {
    const n = 1024, cv = make(n, n), c = cv.getContext('2d'), r = rng(5), R = n / 2 / 2.81, seg = (r0, r1, a0, a1, col, lw = 4) => { c.beginPath(); c.arc(0, 0, r1 * R, a0, a1); c.arc(0, 0, r0 * R, a1, a0, true); c.closePath(); c.fillStyle = col; c.fill(); c.strokeStyle = '#05060b'; c.lineWidth = lw; c.stroke(); };
    c.fillStyle = '#070a14'; c.fillRect(0, 0, n, n); c.translate(n / 2, n / 2);
    for (let k = 0; k < 72; k++) { const a = (k - .5) * TAU / 72 - TAU / 4; seg(1.62, 2.18, a, a + TAU / 72, glass(r, (k / 4 | 0) % 2 ? COBALT : [20, 86, 150], .3), 3); seg(2.18, 2.66, a, a + TAU / 72, glass(r, (k / 4 | 0) % 2 ? [40, 110, 170] : PLUM, .3), 3); }
    for (let k = 0; k < 36; k++) { const a = (k - .5) * TAU / 36 - TAU / 4; seg(2.66, 2.82, a, a + TAU / 36, glass(r, k % 9 === 0 ? RUBY : k % 3 ? MILK : AMBER, .1), 4); }
    for (let k = 0; k < 32; k++) { const a = k * TAU / 32 - TAU / 4; seg(.52, 1.10, a, a + TAU / 32, glass(r, (k / 2 | 0) % 2 ? RUBY : COBALT, .28), 3); seg(1.10, 1.62, a, a + TAU / 32, glass(r, (k / 2 | 0) % 2 ? [190, 60, 30] : SEA, .28), 3); }
    const ray = (a, len, w, c1, c2) => { c.save(); c.rotate(a); for (const s of [1, -1]) { c.beginPath(); c.moveTo(0, -len * R); c.lineTo(s * w * R, -.40 * R); c.lineTo(0, 0); c.closePath(); c.fillStyle = s > 0 ? c1 : c2; c.fill(); c.strokeStyle = '#05060b'; c.lineWidth = 5; c.stroke(); } c.restore(); };
    for (let k = 0; k < 8; k++) ray((k + .5) * TAU / 8, 1.58, .13, glass(r, MILK, .05), glass(r, PALE, .1));
    for (let k = 0; k < 4; k++) ray((k + .5) * TAU / 4, 2.05, .19, glass(r, AMBER, .06), 'rgb(176,104,26)');
    for (let k = 0; k < 4; k++) ray(k * TAU / 4, 2.52, .24, 'rgb(255,226,150)', 'rgb(214,136,40)');
    c.fillStyle = glass(r, COBALT, .05); c.beginPath(); c.arc(0, 0, .46 * R, 0, TAU); c.fill(); c.strokeStyle = '#05060b'; c.lineWidth = 7; c.stroke(); c.fillStyle = c.strokeStyle = 'rgb(255,234,176)'; sign(c, 'sun', 0, 0, .40 * R, 4, false);
    c.fillStyle = 'rgb(255,240,196)'; c.strokeStyle = '#05060b'; c.lineWidth = 4; c.beginPath(); const f = [[0, -2.62], [.09, -2.46], [.05, -2.38], [.16, -2.42], [.17, -2.30], [.05, -2.28], [.03, -2.16]]; c.moveTo(f[0][0] * R, f[0][1] * R); for (const [x, y] of f.slice(1)) c.lineTo(x * R, y * R); for (const [x, y] of f.slice(1).reverse()) c.lineTo(-x * R, y * R); c.closePath(); c.fill(); c.stroke();
    return cv;
  };
  /* engraving: white = metal, black = groove. Four bands: compass scale, weather signs, degree scale, scrolls */
  W.drawEngraving = (font = 'serif') => {
    const w = 2048, b = 128, cv = make(w, b * 4), c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, w, b * 4); c.strokeStyle = c.fillStyle = '#000'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const band = k => { for (const y of [6, b - 6]) { c.fillRect(0, k * b + y - 2, w, 4); } };
    band(0); for (let k = 0; k < 144; k++) { const x = (k + .5) * w / 144 - w / 288, l = k % 12 === 0 ? 0 : k % 4 === 0 ? 40 : k % 2 ? 14 : 24; if (l) { c.fillRect(x - 2, 10, 4, l); c.fillRect(x - 2, b - 10 - l, 4, l); } } c.font = `700 66px ${font}`; ['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'].forEach((t, k) => { for (const x of [k * w / 12, k ? -999 : w]) c.fillText(t, x, b * .54); });
    band(1); ['sun', 'few', 'cloud', 'rain', 'storm', 'snow', 'fog', 'wind', 'moon', 'star', 'plane', 'cloud'].forEach((s, k) => { const x = (k + .5) * w / 12; sign(c, s, x, b * 1.5, 44, 5, s === 'star' || s === 'plane'); c.fillRect((k + 1) * w / 12 - 2, b + 14, 4, b - 28); });
    band(2); for (let k = 0; k < 180; k++) c.fillRect(k * w / 180 - 1.5, b * 2 + 10, 3, k % 5 ? 22 : 46); c.lineWidth = 5; for (let k = 0; k < 24; k++) { const x = (k + .5) * w / 24; c.beginPath(); c.arc(x, b * 2.72, 13, 0, TAU); c.stroke(); c.beginPath(); c.arc(x, b * 2.72, 4, 0, TAU); c.fill(); }
    band(3); c.lineWidth = 5; for (let k = 0; k < 20; k++) { const x = k * w / 20, d = w / 20; c.beginPath(); c.moveTo(x, b * 3.7); c.bezierCurveTo(x + d * .4, b * 3.05, x + d * .9, b * 3.2, x + d * .72, b * 3.52); c.bezierCurveTo(x + d * .6, b * 3.7, x + d * .42, b * 3.5, x + d * .56, b * 3.42); c.stroke(); c.beginPath(); c.moveTo(x + d * .3, b * 3.42); c.quadraticCurveTo(x + d * .5, b * 3.9, x + d, b * 3.7); c.stroke(); }
    return cv;
  };
  W.make = make; W.sign = sign;
})();

/* ================================================================ 3  THE HALL */
/* The weather hall: draws one picture of the scene from a plain description of it. WebGL 2, no library.
     const hall = new Spell.Hall(canvas); await hall.load(); hall.draw(scene);        // `scene` comes from film.js or from the app's header */
(() => {
  'use strict';
  const W = window.Spell = window.Spell || {}; W.ORB = [0, 17.6, 3.36]; W.ORB_R = 1.62;      // the armillary: its heart, and the radius of its rings
  const B = 5.2, BAYS = 7, TAU = Math.PI * 2, clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, D = window.HALL;
  /* ── small vector helpers (columns first, z is up) ── */
  const V = { sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm: a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); } };
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
  const view = (e, t, roll = 0) => { const f = V.norm(V.sub(t, e)); let s = V.norm(V.cross(f, [0, 0, 1])), u = V.cross(s, f); if (roll) { const c = Math.cos(roll), n = Math.sin(roll), s2 = s.map((v, i) => v * c + u[i] * n); u = u.map((v, i) => v * c - s[i] * n); s = s2; } return { m: [s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -V.dot(s, e), -V.dot(u, e), V.dot(f, e), 1], s, u, f }; };
  const lens = (fov, asp, n, f, sx = 0, sy = 0) => { const t = 1 / Math.tan(fov * Math.PI / 360); return [t / asp, 0, 0, 0, 0, t, 0, 0, sx, sy, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; };
  const m3 = { mul: (a, b) => { const o = []; for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o.push(a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2]); return o; }, x: a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, s, 0, -s, c]; }, y: a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 1, 0, s, 0, c]; }, z: a => { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, -s, c, 0, 0, 0, 1]; } };
  W.V = V; W.m3 = m3;

  /* ── the hall's mesh: small steps between neighbours, see pack.py ── */
  async function unpack() {
    const z = Uint8Array.from(atob(D.mesh), c => c.charCodeAt(0)), a = new Uint8Array(await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); let o = 0; const out = {};
    for (const k of ['bay', 'end']) {
      const h = D.head[k], n = h.v, pos = new Uint16Array(n * 4), nor = new Int8Array(n * 4), li = new Uint8Array(n * 8), t = h.t * 3, idx = new Uint16Array(t);
      for (let c = 0; c < 3; c++) { let v = 0; for (let i = 0; i < n; i++) { const d = a[o + i] | a[o + n + i] << 8; v = v + (d & 1 ? -(d + 1 >> 1) : d >> 1) & 65535; pos[i * 4 + c] = v; } o += 2 * n; }
      const bytes = (to, st, c) => { let v = 0; for (let i = 0; i < n; i++) { v = v + a[o + i] & 255; to[i * st + c] = v; } o += n; };
      bytes(nor, 4, 0); bytes(nor, 4, 1); bytes(nor, 4, 2); bytes(nor, 4, 3); bytes(li, 8, 6); for (const c of [0, 1, 2, 3, 4, 5]) bytes(li, 8, c);
      let hi = -1; for (let i = 0; i < t; i++) { const v = hi + 1 - (a[o + i] | a[o + t + i] << 8); idx[i] = v; if (v > hi) hi = v; } o += 2 * t; out[k] = { pos, nor, li, idx, solid: (h.t - h.floor) * 3, floor: h.floor * 3 };
    }
    return out;
  }
  /* ── the armillary: rings, axis, orb and a small aeroplane, unit radius. t = place around the ring, place across it, part + 8 * engraving band (4 = none) ── */
  function armillary() {
    const p = [], n = [], t = [], I = []; const base = () => p.length / 3, push = (P, N, u, v, k) => { p.push(...P); n.push(...N); t.push(u, v, k); };
    const app = (M, v) => M ? [M[0] * v[0] + M[3] * v[1] + M[6] * v[2], M[1] * v[0] + M[4] * v[1] + M[7] * v[2], M[2] * v[0] + M[5] * v[1] + M[8] * v[2]] : v;
    function ring(R, w, h, M, part, out = 4, inn = out, top = 4, z = 0, seg = 120) {   // w: half thickness across the radius, h: half height; out / inn / top: engraving on the outer, inner and flat faces
      const b = Math.min(w, h) * .3, faces = [[[w, -h + b], [w, h - b], [1, 0], out], [[w, h - b], [w - b, h], [.7, .7], 4], [[w - b, h], [-w + b, h], [0, 1], top], [[-w + b, h], [-w, h - b], [-.7, .7], 4], [[-w, h - b], [-w, -h + b], [-1, 0], inn], [[-w, -h + b], [-w + b, -h], [-.7, -.7], 4], [[-w + b, -h], [w - b, -h], [0, -1], top], [[w - b, -h], [w, -h + b], [.7, -.7], 4]];
      for (const [a, c, nn, band] of faces) { const s = base(); for (let i = 0; i <= seg; i++) { const g = i / seg * TAU, cs = Math.cos(g), sn = Math.sin(g), N = app(M, [nn[0] * cs, nn[0] * sn, nn[1]]); for (const [q, v] of [[a, 0], [c, 1]]) push(app(M, [(R + q[0]) * cs, (R + q[0]) * sn, z + q[1]]), N, 1 - i / seg, v, part + 8 * band); } for (let i = 0; i < seg; i++) { const e = s + i * 2; I.push(e, e + 1, e + 2, e + 2, e + 1, e + 3); } }
    }
    function tube(path, rad, M, part, seg = 10) { const s = base(); path.forEach((c, i) => { const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], d = V.norm(V.sub(b, a)), u = V.norm(V.cross(d, Math.abs(d[2]) > .8 ? [1, 0, 0] : [0, 0, 1])), v = V.cross(d, u); for (let k = 0; k <= seg; k++) { const g = k / seg * TAU, N = [0, 1, 2].map(j => u[j] * Math.cos(g) + v[j] * Math.sin(g)); push(app(M, c.map((x, j) => x + N[j] * rad[i])), app(M, N), k / seg, i / path.length, part + 32); } }); for (let i = 0; i < path.length - 1; i++) for (let k = 0; k < seg; k++) { const e = s + i * (seg + 1) + k; I.push(e, e + seg + 1, e + 1, e + 1, e + seg + 1, e + seg + 2); } }
    const ball = (r, part, seg = 28) => { const s = base(); for (let i = 0; i <= seg; i++) for (let k = 0; k <= seg; k++) { const a = i / seg * Math.PI, g = k / seg * TAU, N = [Math.sin(a) * Math.cos(g), Math.sin(a) * Math.sin(g), Math.cos(a)]; push(N.map(x => x * r), N, k / seg, i / seg, part + 32); } for (let i = 0; i < seg; i++) for (let k = 0; k < seg; k++) { const e = s + i * (seg + 1) + k; I.push(e, e + seg + 1, e + 1, e + 1, e + seg + 1, e + seg + 2); } };
    const UP = m3.x(Math.PI / 2);
    ring(1.0, .020, .062, UP, 0, 2, 3); ring(1.09, .075, .020, null, 0, 4, 4, 0);                                              // fixed: the upright ring and the compass card lying flat
    for (const s of [1, -1]) tube([[s * .97, 0, 0], [s * 1.16, 0, 0]], [.045, .03], null, 0);
    tube([[0, 0, 1.02], [0, 0, 1.08], [0, 0, 1.12], [0, 0, 1.17], [0, 0, 1.20], [0, 0, 1.32]], [.03, .055, .06, .03, .022, .0], null, 0);
    ring(.90, .010, .036, null, 1, 2, 2); ring(.90, .010, .028, UP, 1, 3, 3); ring(.90, .010, .028, m3.mul(m3.z(Math.PI / 2), UP), 1, 3, 3); for (const s of [1, -1]) { ring(.90 * Math.cos(.41), .009, .020, null, 1, 4, 4, 4, s * .90 * Math.sin(.41), 90); ring(.90 * Math.cos(1.16), .008, .014, null, 1, 4, 4, 4, s * .90 * Math.sin(1.16), 60); }
    tube([[0, 0, -1.12], [0, 0, -1.0], [0, 0, -.26]], [.0, .018, .018], null, 1); tube([[0, 0, .26], [0, 0, .98], [0, 0, .985], [0, 0, 1.12]], [.018, .018, .05, .0], null, 1);
    ring(.80, .009, .085, m3.x(.409), 2, 1, 1);                                                                             // the wide band with the weather signs
    ball(.205, 3); ring(.27, .006, .013, m3.x(.5), 2, 4, 4, 4, 0, 72); ring(.30, .006, .011, m3.y(1.1), 1, 4, 4, 4, 0, 72);
    /* the stand: a brass bowl of four curved arms on a turned foot, on a stone plinth */
    const turn = (pr, part, seg = 24, sq = 0) => { const s = base(); pr.forEach(([r, z], i) => { const a = pr[Math.max(0, i - 1)], b = pr[Math.min(pr.length - 1, i + 1)], N = V.norm([b[1] - a[1], 0, a[0] - b[0]]); for (let k = 0; k <= seg; k++) { const g = (k + sq) / seg * TAU; push([Math.cos(g) * r, Math.sin(g) * r, z], [Math.cos(g) * N[0], Math.sin(g) * N[0], N[2]], k / seg, 0, part + 32); } }); for (let i = 0; i < pr.length - 1; i++) for (let k = 0; k < seg; k++) { const e = s + i * (seg + 1) + k; I.push(e, e + 1, e + seg + 1, e + seg + 1, e + 1, e + seg + 2); } };
    turn([[.06, -1.13], [.10, -1.16], [.17, -1.20], [.10, -1.25], [.075, -1.32], [.12, -1.40], [.16, -1.46], [.12, -1.52], [.09, -1.56], [.20, -1.62], [.34, -1.66], [.36, -1.70], [.36, -1.73]], 0);
    for (const k of [.5, 1.5, 2.5, 3.5]) { const g = k * TAU / 4, q = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * 1.36, r = 1.12 * Math.sin(a) + .02 * Math.sin(a * 6), z = -1.13 * Math.cos(a) - .02; q.push([Math.cos(g) * r, Math.sin(g) * r, z]); } tube(q, q.map((_, i) => .034 - .012 * i / 14), null, 0, 8); }
    for (const [r0, z0, z1] of [[.62, -1.86, -1.73], [.80, -1.95, -1.86], [.98, -2.04, -1.95]]) { const s = base(), e = 8; for (let k = 0; k < e; k++) { const a = (k + .5) / e * TAU, b = (k + 1.5) / e * TAU, m = (a + b) / 2, A1 = [Math.cos(a) * r0, Math.sin(a) * r0], B1 = [Math.cos(b) * r0, Math.sin(b) * r0], N = [Math.cos(m), Math.sin(m), 0], o = base(); for (const [q, z] of [[A1, z0], [B1, z0], [A1, z1], [B1, z1]]) push([...q, z], N, q[0] * .4, z, 5 + 32); I.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); for (const q of [A1, B1, [0, 0]]) push([...q, z1], [0, 0, 1], q[0] * .4, q[1] * .4, 5 + 32); I.push(o + 4, o + 5, o + 6); } }
    /* the aeroplane, nose along +y, at the end of an arm */
    const at = v => [v[0] + .66, v[1], v[2]], q = [[0, -.115, .012], [0, -.09, .012], [0, -.02, .004], [0, .05, 0], [0, .085, 0], [0, .105, 0]]; tube(q.map(at), [.002, .008, .019, .023, .019, .0], null, 4, 12);
    const wing = (y0, y1, hw, z, c0, c1) => { const s = base(); for (const sg of [1, -1]) for (const [x, w, zz] of [[0, 1, z], [hw * .8, .86, z + .008], [hw, .4, z + .012]]) for (const [y, N] of [[y1, [0, .3, .95]], [y0, [0, -.3, .95]]]) { const m = (y0 + y1) / 2; push(at([sg * x, m + (y - m) * w * (x ? c1 : c0), zz + .003]), N, 0, 0, 36); push(at([sg * x, m + (y - m) * w * (x ? c1 : c0), zz - .003]), [N[0], N[1], -N[2]], 0, 0, 36); } for (const g of [0, 12]) for (let i = 0; i < 2; i++) { const e = s + g + i * 4; I.push(e, e + 2, e + 4, e + 4, e + 2, e + 6, e + 1, e + 5, e + 3, e + 3, e + 5, e + 7); } };
    wing(-.012, .052, .175, .018, 1, .8); wing(-.108, -.078, .062, .016, 1, .8); tube([[0, -.112, .014], [0, -.105, .055]].map(at), [.004, .013], null, 4, 6); tube([[.22, 0, 0], [.655, 0, -.004]], [.005, .004], null, 4, 6);
    return { p: new Float32Array(p), n: new Float32Array(n), t: new Float32Array(t), i: new Uint16Array(I) };
  }
  function candle() { const p = [], n = [], I = [], pr = [[1.12, 0], [1.0, .03], [.97, .5], [1.0, .86], [1.09, .93], [1.0, .985], [.80, 1.0], [.70, .965], [0, .955]], s = 12; pr.forEach(([r, z], i) => { const a = pr[Math.max(0, i - 1)], b = pr[Math.min(8, i + 1)], N = V.norm([(b[1] - a[1]) * 8, 0, (a[0] - b[0])]); for (let k = 0; k <= s; k++) { const g = k / s * TAU, dr = i > 2 && i < 6 ? .06 * Math.sin(k * 2.9) : 0; p.push(Math.cos(g) * (r + dr), Math.sin(g) * (r + dr), z, 1); n.push(Math.cos(g) * N[0], Math.sin(g) * N[0], N[2]); } }); for (let i = 0; i < 8; i++) for (let k = 0; k < s; k++) { const e = i * (s + 1) + k; I.push(e, e + 1, e + s + 1, e + s + 1, e + 1, e + s + 2); } return { p: new Float32Array(p), n: new Float32Array(n), i: new Uint16Array(I) }; }

  class Hall {
    constructor(canvas) {
      const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('This browser has no WebGL 2');
      this.gl = gl; this.canvas = canvas; this.P = {}; this.F = {}; this.X = {}; this.hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')); gl.getExtension('EXT_color_buffer_half_float');
      const S = this.hdr ? gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) : []; this.samples = Math.min(4, S && S.length ? Math.max(...S) : 0); this.scale = 1;
    }
    async load(font) {
      const gl = this.gl, K = gl.getExtension('KHR_parallel_shader_compile'), jobs = [];
      for (const [k, [v, f]] of Object.entries(W.SHADERS)) { const P = gl.createProgram(); [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].forEach(([t, src]) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(P, s); }); gl.linkProgram(P); jobs.push([k, P]); }
      const [mesh, envK, envS, letters] = await Promise.all([unpack(), ...['envK', 'envS', 'letters'].map(k => this.picture(D[k]))]);
      for (let i = 0; K && i < 900 && jobs.some(j => !gl.getProgramParameter(j[1], K.COMPLETION_STATUS_KHR)); i++) await new Promise(r => setTimeout(r, 10));
      for (const [k, P] of jobs) { if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw new Error(`${k}: ${gl.getAttachedShaders(P).map(s => gl.getShaderInfoLog(s)).join(' ') || gl.getProgramInfoLog(P)}`); const u = {}, n = gl.getProgramParameter(P, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(P, i); u[a.name.replace(/\[0\]$/, '')] = { l: gl.getUniformLocation(P, a.name), t: a.type, n: a.size }; } this.P[k] = { P, u }; }
      const va = this.vao(); this.tri = va; this.buf(new Float32Array([-1, -1, 3, -1, -1, 3])); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); this.empty = this.vao();
      this.noise(); const A = { flip: true, mip: true, aniso: true };
      this.X.win = this.tex(W.drawWindow(), A); this.X.rose = this.tex(W.drawRose(), A); this.X.eng = this.tex(W.drawEngraving(font), { flip: false, mip: true, aniso: true, wrap: true }); this.X.envK = this.tex(envK, { mip: true, wrapX: true }); this.X.envS = this.tex(envS, { mip: true, wrapX: true }); this.X.letters = this.tex(letters, {});
      this.meshes = {}; for (const k of ['bay', 'end']) { const m = mesh[k]; this.meshes[k] = { v: this.vao(), solid: m.solid, floor: m.floor }; const at = (d, l, n, type, st) => { this.buf(d); l.forEach(([loc, off]) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, type, true, st, off); }); }; at(m.pos, [[0, 0]], 3, gl.UNSIGNED_SHORT, 8); at(m.nor, [[1, 0]], 4, gl.BYTE, 4); at(m.li, [[2, 0], [3, 4]], 4, gl.UNSIGNED_BYTE, 8); this.index(m.idx); }
      const f3 = (d, loc, n = 3) => { this.buf(d); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 0, 0); };
      const a = armillary(); this.meshes.arm = { v: this.vao(), n: a.i.length }; f3(a.p, 0); f3(a.n, 1); f3(a.t, 2); this.index(a.i);
      const c = candle(), list = [], kind = []; for (let b = 0; b < BAYS; b++) { for (const [x, y, z] of D.candles) { const k = list.length / 4; list.push(x, y + b * B, z - .36, (k * .618) % 1); kind.push(.034 + .008 * ((k * .37) % 1), .30 + .16 * ((k * .73) % 1), 1, b); } for (const s of [1, -1]) for (const [x, y, z] of [[3.42, 0, 3.02], [3.56, .34, 2.86], [3.56, -.34, 2.86]]) { list.push(s * x, y + b * B, z, ((list.length / 4) * .618) % 1); kind.push(.032, .40, 0, b); } }
      this.candles = list.length / 4; const inst = (d, loc) => { this.buf(d); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(loc, 1); }; const L4 = new Float32Array(list), K4 = new Float32Array(kind);
      this.meshes.wax = { v: this.vao(), n: c.i.length }; f3(c.p, 0, 4); f3(c.n, 1); inst(L4, 4); inst(K4, 5); this.index(c.i); this.meshes.flame = { v: this.vao() }; inst(L4, 4); inst(K4, 5);
      const mk = D.mark, pt = D.points, n = pt.length / 4, F = new Float32Array(n * 4), hw = mk.w * mk.k / 2; for (let i = 0; i < n; i++) { const s = pt[i * 4], c2 = mk.cells[s]; F.set([s, (pt[i * 4 + 1] + hw) / (2 * hw), (c2.y1 - pt[i * 4 + 2]) / (c2.y1 - c2.y0), pt[i * 4 + 3]], i * 4); } this.drops = n; const T = this.X.points = { t: gl.createTexture(), d: gl.TEXTURE_2D }; gl.bindTexture(T.d, T.t); gl.texImage2D(T.d, 0, gl.RGBA32F, n, 1, 0, gl.RGBA, gl.FLOAT, F); gl.texParameteri(T.d, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(T.d, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.bindVertexArray(null); this.ready = true; return this;
    }
    picture(src) { return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('picture')); i.src = src; }); }
    vao() { const v = this.gl.createVertexArray(); this.gl.bindVertexArray(v); return v; }
    buf(d) { const gl = this.gl, b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); }
    index(d) { const gl = this.gl; gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, d, gl.STATIC_DRAW); }
    tex(img, o) { const gl = this.gl, T = { t: gl.createTexture(), d: gl.TEXTURE_2D }; gl.bindTexture(T.d, T.t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, !!o.flip); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.texImage2D(T.d, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); if (o.mip) gl.generateMipmap(T.d); this.filter(T, o); return T; }
    filter(T, o) { const gl = this.gl; gl.texParameteri(T.d, gl.TEXTURE_MIN_FILTER, o.mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(T.d, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(T.d, gl.TEXTURE_WRAP_S, o.wrap || o.wrapX ? gl.REPEAT : gl.CLAMP_TO_EDGE); gl.texParameteri(T.d, gl.TEXTURE_WRAP_T, o.wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE); const A = o.aniso && gl.getExtension('EXT_texture_filter_anisotropic'); if (A) gl.texParameterf(T.d, A.TEXTURE_MAX_ANISOTROPY_EXT, 4); }
    noise() { const gl = this.gl, n = 512, T = this.X.noise = { t: gl.createTexture(), d: gl.TEXTURE_2D }, f = gl.createFramebuffer(); gl.bindTexture(T.d, T.t); gl.texStorage2D(T.d, 10, gl.RGBA8, n, n); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, T.d, T.t, 0); gl.viewport(0, 0, n, n); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(this.tri); gl.useProgram(this.P.noise.P); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f); gl.bindTexture(T.d, T.t); gl.generateMipmap(T.d); this.filter(T, { mip: true, wrap: true, aniso: true }); }
    target(k, w, h, deep) {
      const gl = this.gl; w = Math.max(2, w | 0); h = Math.max(2, h | 0); let T = this.F[k]; if (T && T.w === w && T.h === h) return T; if (T) { gl.deleteTexture(T.t); gl.deleteFramebuffer(T.f); if (T.mf) { gl.deleteFramebuffer(T.mf); gl.deleteRenderbuffer(T.c); } if (T.z) gl.deleteRenderbuffer(T.z); }
      T = this.F[k] = { w, h, t: gl.createTexture(), d: gl.TEXTURE_2D, f: gl.createFramebuffer() }; gl.bindTexture(T.d, T.t); if (this.hdr) gl.texImage2D(T.d, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null); else gl.texImage2D(T.d, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); this.filter(T, {}); gl.bindFramebuffer(gl.FRAMEBUFFER, T.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, T.d, T.t, 0);
      if (deep) { const s = this.samples; T.z = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, T.z); if (s) { gl.renderbufferStorageMultisample(gl.RENDERBUFFER, s, gl.DEPTH_COMPONENT24, w, h); T.c = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, T.c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, s, gl.RGBA16F, w, h); T.mf = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, T.mf); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, T.c); } else gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, T.z); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && s) { this.samples = 0; delete this.F[k]; return this.target(k, w, h, deep); } }
      return T;
    }
    use(k, U) {
      const gl = this.gl, p = this.P[k]; gl.useProgram(p.P); let unit = 0; const set = (n, v) => { const u = p.u[n]; if (!u || v == null) return; switch (u.t) { case gl.SAMPLER_2D: gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(v.d, v.t); gl.uniform1i(u.l, unit++); break; case gl.FLOAT: u.n > 1 ? gl.uniform1fv(u.l, v) : gl.uniform1f(u.l, v); break; case gl.FLOAT_VEC2: gl.uniform2fv(u.l, v); break; case gl.FLOAT_VEC3: gl.uniform3fv(u.l, v); break; case gl.FLOAT_VEC4: gl.uniform4fv(u.l, v); break; case gl.FLOAT_MAT3: gl.uniformMatrix3fv(u.l, false, v); break; case gl.FLOAT_MAT4: gl.uniformMatrix4fv(u.l, false, v); } };
      for (const n in p.u) set(n, n in U ? U[n] : this.U[n]);
    }
    quad(k, U, T) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, T ? T.f : null); gl.viewport(0, 0, T ? T.w : this.canvas.width, T ? T.h : this.canvas.height); gl.bindVertexArray(this.tri); this.use(k, U); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    strip(k, U, n) { if (n < 1) return; const gl = this.gl; gl.bindVertexArray(this.empty); this.use(k, U); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n | 0); }

    /* S: the scene, see film.js for every value */
    draw(S) {
      const gl = this.gl, cw = this.canvas.width, ch = this.canvas.height, w = Math.round(cw * this.scale), h = Math.round(ch * this.scale), asp = w / h, main = this.target('main', w, h, true), c = S.cam, k = S.look, cam = c.at, flat = [cam[0], cam[1], -cam[2]];
      const vw = view(cam, c.to, c.roll || 0), VP = mul(lens(c.fov, asp, .08, 70, 0, c.shift || 0), vw.m), ig = new Float32Array(13); for (let i = 0; i < BAYS; i++) ig[i + 2] = S.ignite[i] * (1 + .035 * Math.sin(S.t * 9 + i * 2.1) * Math.sin(S.t * 5.3 + i)); ig[1] = ig[2]; ig[0] = ig[2]; ig[9] = ig[8] * .4;
      const spin = S.spin || 0, tilt = m3.mul(m3.y(.42), m3.x(-.30)), G = [m3.z(S.card || 0), m3.mul(tilt, m3.z(spin)), m3.mul(m3.mul(tilt, m3.z(-spin * .62 + 1.1)), m3.x(.10)), m3.z(spin * 1.7), m3.mul(m3.mul(tilt, m3.x(.409)), m3.z(-spin * 1.25)), m3.z(0)], first = clamp(Math.floor((cam[1] - 1.2) / B), 0, BAYS - 1);
      const fl = k.flash || 0, flc = (v, p) => [v[0] + fl * p * .80, v[1] + fl * p, v[2] + fl * p * 1.5]; const g = ig.slice(2, 9).reduce((a, b) => a + b, 0) / BAYS, haze = [0, 1, 2].map(i => k.haze[i] + fl * .010 + g * [.080, .040, .016][i] * (k.candle ?? 1));
      this.U = { T: S.t, Nz: this.X.noise, Lo: D.head.lo, Hi: D.head.hi, Sc: D.head.scale, VP, Ig: ig, Cam: cam, CamR: vw.s, CamU: vw.u, Px: 2 * Math.tan(c.fov * Math.PI / 360) / h, KG: k.candle ?? 1, MoonC: flc(k.moonlight, .62), SkyC: flc(k.skylight, .50), Op: S.open, Sp: [...S.spark.at, S.spark.power], SpC: [1, .74, .40], Or: [...W.ORB, S.orb], OrC: [1, .62, .28], Haze: haze, Hz: k.fog,
        EnvK: this.X.envK, EnvS: this.X.envS, EnS: [D.env.envk, D.env.envs], Win: this.X.win, Ros: this.X.rose, Eng: this.X.eng, WinC: flc(k.window, 2.2), RosC: flc(k.rose, 2.6), SkZ: k.zenith, SkH: k.horizon, CloL: k.cloudLight, CloD: k.cloudDark, Mo: [...V.norm(k.moon), k.moonPower], Wx: [k.cover, k.stars, fl, k.day ? 1 : 0], Wv: k.wind, Bolt: k.bolt || [0, 0, 0, 0], Fz: 1, Rs: W.ORB_R, Gm: new Float32Array(G.flat()), Pl: [first * 2, 1, 0, 0], Fr: [1, 0, 0, 0] };
      const U = this.U, n = (BAYS - first) * 2;
      gl.bindFramebuffer(gl.FRAMEBUFFER, main.mf || main.f); gl.viewport(0, 0, w, h); gl.clearColor(...haze, 1); gl.clearDepth(1); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const hall = (z, C) => { const M = this.meshes; gl.bindVertexArray(M.bay.v); this.use('hall', { Pl: [first * 2, z, 0, 0], Cam: C }); gl.drawElementsInstanced(gl.TRIANGLES, M.bay.solid, gl.UNSIGNED_SHORT, 0, n); gl.bindVertexArray(M.end.v); gl.uniform4fv(this.P.hall.u.Pl.l, [0, z, 0, 1]); gl.drawElements(gl.TRIANGLES, M.end.solid, gl.UNSIGNED_SHORT, 0); gl.bindVertexArray(M.arm.v); this.use('arm', { Fz: z, Cam: C }); gl.drawElements(gl.TRIANGLES, M.arm.n, gl.UNSIGNED_SHORT, 0); gl.bindVertexArray(M.wax.v); this.use('wax', { Fz: z, Cam: C }); gl.drawElementsInstanced(gl.TRIANGLES, M.wax.n, gl.UNSIGNED_SHORT, 0, this.candles); };
      const flames = (z, C) => { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.bindVertexArray(this.meshes.flame.v); this.use('flame', { Fz: z, Cam: C, Halo: 0 }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.candles); this.use('flame', { Fz: z, Cam: C, Halo: .80 + 9 * k.fog, Hg: .13 + k.fog * 1.2 }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.candles); gl.depthMask(true); gl.disable(gl.BLEND); };
      hall(-1, flat); flames(-1, flat); hall(1, cam);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.SRC_ALPHA); gl.bindVertexArray(this.meshes.bay.v); this.use('hall', {}); gl.drawElementsInstanced(gl.TRIANGLES, this.meshes.bay.floor, gl.UNSIGNED_SHORT, this.meshes.bay.solid * 2, n); gl.disable(gl.BLEND);
      gl.enable(gl.BLEND); gl.depthMask(false);
      if (S.open > .02 && k.wisps > 0) { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); this.strip('wisp', { Ws: [k.wispZ ?? 11.6, k.wispH ?? 3, k.wispS ?? 1.7, k.wisps * clamp(S.open * 1.6 - .5)] }, 34); }
      gl.blendFunc(gl.ONE, gl.ONE); if (k.beam && k.beam.some(v => v > .001)) this.strip('beam', { Bd: V.norm(k.beamDir || [-.74, -.46, -.56]), BeC: k.beam.map(v => v * (1 + fl * 11)), First: first }, (BAYS - first) * 6);
      flames(1, cam); gl.enable(gl.BLEND); gl.depthMask(false);
      const near = clamp(S.open * 1.8 - .8); if (k.rain) this.strip('fall', { Snow: 0, FaC: k.fall.map(v => v * near * (1 + fl * 3)) }, k.rain); if (k.snow) this.strip('fall', { Snow: 1, FaC: k.fall.map(v => v * near) }, k.snow);
      this.strip('spark', { Tm: [0, 1, 0, 2] }, 170); if (S.orb > .01) this.strip('spark', { Tm: [0, 1, 0, 4], Cnt: S.orb }, 1);
      if (S.path) { const q = { Pt: S.path.pts }; if (S.t < S.path.t1 + 2) this.strip('spark', { ...q, Cnt: 760, Tm: [S.path.t0, S.path.t1, S.t, 0] }, 760); if (S.t > S.path.t1 && S.t < S.path.t1 + 2.6) this.strip('spark', { ...q, Tm: [S.path.t0, S.path.t1, S.t, 1] }, 260); if (S.spark.head > .001) { gl.disable(gl.DEPTH_TEST); this.strip('spark', { ...q, Cnt: S.spark.head, Tm: [S.path.t0, S.path.t1, S.t, 3] }, 1); gl.enable(gl.DEPTH_TEST); } }
      gl.depthMask(true); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      if (main.mf) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, main.mf); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, main.f); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); }
      const mk = S.mark && S.mark.a > 0 && S.mark.t > 0 ? this.lettering(S.mark, asp) : null; if (mk) { gl.bindFramebuffer(gl.FRAMEBUFFER, main.f); gl.viewport(0, 0, w, h); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); this.strip('mark', { ...mk, Mk: [S.mark.t, S.mark.a, 1, S.mark.tilt || 0] }, 2); if (S.mark.t < 3) this.strip('drop', { ...mk, Mk: [S.mark.t, S.mark.a, 1, 0], Pnt: this.X.points, Tm: [0, 0, 0, 0] }, this.drops); gl.disable(gl.BLEND); }
      const bl = []; let s = main; for (let i = 0; i < 5; i++) { const T = this.target('b' + i, s.w >> 1, s.h >> 1); this.quad('down', { t: s, px: [1 / s.w, 1 / s.h], knee: i ? 0 : .9 }, T); bl.push(T); s = T; } gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = 4; i > 0; i--) this.quad('up', { t: bl[i], px: [1 / bl[i].w, 1 / bl[i].h], k: .92 }, bl[i - 1]); gl.disable(gl.BLEND);
      this.quad('finish', { t: main, b: bl[0], R: [cw, ch], E: S.exposure ?? 1, Bl: S.bloom ?? .11, Vg: S.vignette ?? .55, Gr: .035, Fade: S.fade ?? 1, Sh: S.shade || [0, 1, 0, 0] }, null);
      if (mk) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); this.strip('mark', { ...mk, Mk: [S.mark.t, S.mark.a * (S.fade ?? 1), 0, S.mark.tilt || 0] }, 2); gl.disable(gl.BLEND); }
    }
    /* where the two lines of lettering stand, in clip space. m: {y: height of the middle 0..1 from the top, w: width as a part of the screen, line: true = one line} */
    lettering(m, asp) {
      const K = D.mark, tw = K.w * K.k, z = 2 * m.w / tw * (m.line ? .62 : 1), hy = z * asp, cy = 1 - 2 * m.y, [A, G] = K.cells, H = A.h + G.h, box = (c, x, y, s) => [x - tw / 2 * z * s, y - (c.y1) * hy * s, x + tw / 2 * z * s, y - c.y0 * hy * s];     // y: height of the base line
      const b = m.line ? [...box(A, -.62 * m.w * 1.02 + .08 * m.w, cy - 330 * hy, 1), ...box(G, .74 * m.w, cy - 330 * hy, 1)] : [...box(A, 0, cy + 60 * hy, 1), ...box(G, 0, cy + 60 * hy - 1010 * hy * .86 - 40 * hy, .86)];
      return { Lt: this.X.letters, Lp: [1 / K.w, 1 / K.h], Bx: new Float32Array(b), Tx: new Float32Array([0, A.h / H, 1, 0, 0, 1, 1, A.h / H]), As: [asp, 1] };
    }
    free() { const x = this.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
  }
  W.Hall = Hall;
})();

/* ================================================================ 4  THE FILM AND THE WEATHER THAT DRIVES IT */
/* The startup film and the weather that drives it. Everything here is plain numbers; hall.js draws them. */
(() => {
  'use strict';
  const W = window.Spell = window.Spell || {}, TAU = Math.PI * 2, B = 5.2, clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, sm = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }, mix = (a, b, k) => a + (b - a) * k, mixv = (a, b, k) => a.map((v, i) => mix(v, b[i], k)), inOut = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

  /* ── how the hall looks in each kind of weather ──
     zenith, horizon: the sky; moon: direction of moon or sun; cover: clouds 0..1; moonlight: through the windows; skylight: through the open vault; fog: haze per metre; wisps: cloud under the vault */
  const NIGHT = { day: 0, zenith: [.010, .016, .052], horizon: [.045, .062, .150], stars: 1, moon: [-.13, .60, .80], moonWide: [.36, .86, .50], moonPower: 1, cover: 0, cloudLight: [.16, .20, .34], cloudDark: [.014, .018, .042], moonlight: [.030, .050, .130], skylight: [.030, .046, .115], window: [.20, .31, .74], rose: [1.15, 1.15, 1.45], haze: [.003, .005, .013], fog: .009, wisps: 0, wind: [2, 5], rain: 0, snow: 0, beam: [.014, .023, .052], candle: .56 };
  const DAY = { day: 1, zenith: [.075, .22, .66], horizon: [.42, .60, .95], stars: 0, moon: [-.10, .52, .85], moonWide: [.36, .86, .50], moonPower: .8, cover: 0, cloudLight: [1.15, 1.12, 1.06], cloudDark: [.30, .36, .48], moonlight: [.27, .27, .25], skylight: [.26, .33, .47], window: [1.15, 1.18, 1.10], rose: [2.3, 2.15, 1.9], haze: [.024, .027, .030], fog: .010, wisps: 0, wind: [2, 5], rain: 0, snow: 0, beam: [.17, .135, .080], candle: .50, exposure: .92 };
  const DUSK = { ...DAY, zenith: [.026, .030, .150], horizon: [1.45, .46, .17], stars: .55, moon: [-.10, .56, .82], moonPower: .34, cloudLight: [1.22, .43, .25], cloudDark: [.080, .054, .165], moonlight: [.170, .074, .070], skylight: [.115, .078, .160], window: [1.05, .50, .34], rose: [2.2, 1.25, .95], haze: [.017, .010, .018], beam: [.17, .070, .028], candle: .54, exposure: 1 };
  W.LOOKS = {
    clear: { ...NIGHT },
    few: { ...NIGHT, cover: .42, wisps: .22, wind: [4, 9] },
    rain: { ...NIGHT, cover: 1, stars: 0, moonPower: .10, zenith: [.012, .018, .036], horizon: [.030, .040, .066], cloudLight: [.085, .105, .150], cloudDark: [.012, .016, .028], moonlight: [.030, .044, .082], skylight: [.034, .046, .078], window: [.13, .19, .34], rose: [.34, .40, .58], wisps: .62, wispZ: 12.0, rain: 700, fall: [.17, .21, .30], wind: [5, 11], fog: .016, beam: [.005, .007, .012] },
    storm: { ...NIGHT, cover: 1, stars: 0, moonPower: .04, zenith: [.012, .014, .034], horizon: [.030, .030, .060], cloudLight: [.085, .085, .150], cloudDark: [.008, .009, .020], moonlight: [.026, .032, .070], skylight: [.030, .034, .072], window: [.12, .15, .32], rose: [.32, .34, .58], wisps: .75, wispZ: 11.8, rain: 1000, fall: [.18, .21, .32], wind: [10, 22], storm: 1, fog: .018, beam: [.006, .007, .013] },
    snow: { ...NIGHT, cover: .92, stars: .10, moonPower: .35, zenith: [.024, .032, .066], horizon: [.080, .096, .150], cloudLight: [.20, .24, .34], cloudDark: [.034, .042, .070], moonlight: [.066, .088, .150], skylight: [.085, .105, .165], window: [.30, .40, .66], rose: [.70, .78, 1.0], wisps: .30, wispZ: 12.4, snow: 900, fall: [.75, .82, .98], wind: [2, 5], fog: .016, beam: [.012, .016, .026] },
    fog: { ...NIGHT, cover: 1, stars: 0, moonPower: .16, zenith: [.034, .040, .058], horizon: [.070, .080, .105], cloudLight: [.115, .130, .165], cloudDark: [.050, .058, .080], moonlight: [.046, .058, .090], skylight: [.060, .072, .100], window: [.17, .21, .31], rose: [.40, .45, .58], wisps: .95, wispZ: 7.4, wispH: 8, wispS: 2.1, haze: [.026, .030, .042], wind: [0, 1], fog: .075, beam: [.004, .005, .008] },
    day: { ...DAY, cover: .34, wisps: 0, wind: [5, 10] },
    dusk: { ...DUSK, cover: .44, wisps: 0, wind: [4, 8] }
  };
  /* what a grey sky changes by day; the rest (rain, snow, wind) stays as at night */
  const GREY = { day: 1, zenith: [.170, .200, .260], horizon: [.300, .340, .400], stars: 0, moonPower: .04, cloudLight: [.460, .500, .570], cloudDark: [.130, .155, .200], moonlight: [.115, .130, .155], skylight: [.140, .162, .200], window: [.52, .60, .70], rose: [1.15, 1.15, 1.20], haze: [.016, .019, .024], beam: [.012, .014, .018], fall: [.34, .38, .44], exposure: .96 };
  /* a report in numbers -> the look of the hall. {phase: night | dusk | day, wind: [from, kt], sm: miles, base: ft of the lowest BKN/OVC or null, cover: CLR..OVC, wx: "-RA BR"} */
  W.lookFor = m => {
    const wx = m.wx || '', key = /TS/.test(wx) ? 'storm' : /SN/.test(wx) ? 'snow' : m.sm < 3 && /FG|BR|HZ/.test(wx) ? 'fog' : /RA|DZ|SH/.test(wx) ? 'rain' : m.cover && !/CLR|SKC/.test(m.cover) ? 'few' : 'clear', open = key === 'few' || key === 'clear', cover = { FEW: .30, SCT: .46, BKN: .74, OVC: 1 }[m.cover] ?? 0, night = W.LOOKS[key]; let L;
    if (!m.phase || m.phase === 'night') L = key === 'few' ? { ...night, cover } : { ...night };
    else if (open) L = { ...W.LOOKS[m.phase], cover: m.phase === 'dusk' ? Math.max(.12, cover * .9) : cover * .82 };
    else { const g = { ...night, ...GREY }; if (key === 'fog') Object.assign(g, { haze: [.060, .066, .078], zenith: [.24, .26, .30], horizon: [.34, .36, .40], cloudLight: [.42, .45, .50], cloudDark: [.24, .26, .31] }); if (key === 'snow') Object.assign(g, { fall: [1.0, 1.06, 1.15], zenith: [.24, .28, .35] }); if (key === 'storm') Object.assign(g, { zenith: [.10, .12, .17], cloudDark: [.06, .075, .11], cloudLight: [.30, .33, .40], skylight: [.10, .12, .16] }); L = m.phase === 'day' ? g : { ...W.blend(night, g, .42), horizon: [.36, .20, .15], day: 0 }; }
    if (m.wind) { const a = (m.wind[0] + 180) * Math.PI / 180, v = Math.min(m.wind[1], 40); L.wind = [Math.sin(a) * v, Math.cos(a) * v]; } if (m.base && key !== 'fog') L.wispZ = 8.6 + 4.4 * clamp(m.base / 6000); return L;
  };
  W.blend = (a, b, k) => { const o = {}; for (const n in { ...a, ...b }) { const p = a[n], q = b[n]; o[n] = Array.isArray(p) && Array.isArray(q) ? mixv(p, q, k) : typeof p === 'number' && typeof q === 'number' && n !== 'day' ? mix(p, q, k) : k < .5 ? p ?? q : q ?? p; } o.rain = Math.round(mix(a.rain || 0, b.rain || 0, k)); o.snow = Math.round(mix(a.snow || 0, b.snow || 0, k)); return o; };
  /* lightning: about every five seconds, two or three quick flashes */
  const BOLTS = [3.25, 5.05]; for (let k = 0; k < 400; k++) { const r = Math.sin(k * 91.7) * 43758.5; BOLTS.push(BOLTS[k + 1] + 3.4 + (r - Math.floor(r)) * 4); }
  W.flash = t => { let f = 0, bolt = [0, 0, 0, 0]; for (let k = 0; k < BOLTS.length && BOLTS[k] <= t; k++) { const a = t - BOLTS[k]; if (a > 1.2) continue; const h = (k * .618) % 1; for (const [d, p] of [[0, .42], [.20, .62]]) if (a >= d) f += p * sm(0, .035, a - d) * Math.exp(-(a - d) * 6); bolt = [(h - .5) * 1.3, 1.05 + h * .6, h * 7 + k, 1]; } return { f: Math.min(.8, f), bolt }; };

  /* ── the flight of the spark: struck in front of you, down the centre line in a loose spiral, into the heart of the armillary ── */
  const O = W.ORB, T0 = .45, T1 = 2.55, N = 48, path = new Float32Array(N * 3), at = u => { const e = Math.pow(u, 1.55), y = mix(3.1, O[1], e), r = .85 * Math.sin(Math.min(1, u * 1.25) * Math.PI), a = u * TAU * 1.55 + .4; const up = sm(.72, 1, u); return [Math.sin(a) * r * (1 - up * .6) + .22 * (1 - u), y, mix(2.35 + .8 * Math.cos(a) * sm(0, .2, u) * (1 - up), O[2], up * up)]; };
  for (let i = 0; i < N; i++) path.set(at(i / (N - 1)), i * 3);
  const passes = [0, 1, 2, 3, 4, 5, 6].map(b => { if (b > 2) return T1 + .02 + (b - 3) * .13; let u = 0; while (u < 1 && at(u)[1] < (b + .30) * B) u += .004; return T0 + u * (T1 - T0) + (b ? 0 : .02); });
  const FILM = W.FILM = { dur: 6.2, T0, T1, short: 2.30, title: 3.25 };

  /* px, py: where the pointer is, -1..1 (computers only): the view leans a little with it */
  const camera = (t, asp, tt = t, px = 0, py = 0) => {
    const wide = sm(.62, 1.5, asp), k = inOut(clamp(t / 5.4)) * .92 + t * .013, tip = sm(1.9, 4.3, t);
    const y = mix(.9, mix(6.4, 5.4, wide), k), z = mix(1.75, 2.55, k), el = mix(mix(.085, .10, wide), mix(.435, .285, wide), tip), sway = .10 * Math.sin(tt * .55) * (1 - .5 * k) + px * .22, z2 = z - py * .10 + .03 * Math.sin(tt * .37) * k; return { at: [sway, y, z2], to: [sway * .3, y + 10, z2 + 10 * Math.tan(el)], fov: mix(74, 52, wide), roll: .008 * Math.sin(tt * .8) };
  };
  /* the scene at time t. o: {look, aspect, exit: 0..1 the lettering goes and the app comes, hold: seconds since the film stood still, px, py} */
  W.scene = (t, o) => {
    const asp = o.aspect, tt = t + (o.hold || 0), L = { ...o.look }, ig = passes.map(p => { const d = t - p; return d <= 0 ? 0 : sm(0, .30, d) * (1 + .75 * Math.exp(-d * 3.6)); }), u = clamp((t - T0) / (T1 - T0)), sp = at(u), lit = sm(T0 - .02, T0 + .12, t), end = sm(T1 + .16, T1 - .02, t), strike = Math.exp(-Math.pow((t - T0 - .08) * 9, 2)) * 1.6;
    const orb = t < T1 - .05 ? 0 : 1.0 * sm(T1 - .05, T1 + .12, t) * (1 + 2.6 * Math.exp(-(t - T1) * 2.4)) * (1 + .05 * Math.sin(tt * 4.1)), d = Math.max(0, tt - T1 + .1), spin = 2.4 * (1 - Math.exp(-d * .9)) + d * .32; if (L.storm) { const q = W.flash(tt); L.flash = q.f; L.bolt = q.bolt; }
    const wide = asp > 1; if (wide && L.moonWide) L.moon = L.moonWide; const m = (t - FILM.title) * .92; return { t: tt, look: L, cam: camera(t, asp, tt, o.px, o.py), ignite: ig, spark: { at: sp, power: (lit * 1.35 + strike) * end * (1 + .12 * Math.sin(t * 37)), head: (lit + strike * .7) * end }, orb, spin, card: 0, open: clamp((t - 2.70) / 1.75), path: { pts: path, t0: T0, t1: T1 },
      mark: { t: m, a: 1 - (o.exit || 0), y: mix(.285, .262, sm(.7, 1.3, asp)), w: mix(.90, Math.min(.44, .74 / asp), sm(.62, 1.2, asp)), tilt: .9 * Math.sin(tt * .55 - 1.2) }, shade: [.71, .20, .42 * sm(3.2, 4.2, t) * (1 - (o.exit || 0)), 0], fade: sm(0, .5, t), exposure: (L.exposure ?? 1.0) * (1 - .10 * (o.exit || 0)), bloom: .115 };
  };
  W.ease = { clamp, sm, mix, inOut };
})();

/* ================================================================ 5  THE CONDUCTOR: plays the film, hands over to the app, keeps the hall alive behind it
   const show = new Spell.Show(stage, canvas); show.on = { state(m), time(t), leave(), fail(why) }; await show.ready;
   show.play(short); show.release() = the app is ready, the film may open; show.skip(); show.setLook(look, seconds); show.pause(true). */
(() => {
  'use strict';
  const W = window.Spell, clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, FILM = W.FILM, LEAVE = .95;      // LEAVE: seconds the lettering needs to go while the app comes
  const media = q => !!(window.matchMedia && window.matchMedia(q).matches), get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, put = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { } };
  W.isStill = () => media('(prefers-reduced-motion: reduce)') || get('efb_spell_hall') === 'still' || +get('efb_spell_slow') >= 2;      // a picture instead: Reduce Motion, "Still picture" in the theme's options, or too slow twice on this device

  class Show {
    constructor(stage, canvas) {
      this.stage = stage; this.canvas = canvas; this.on = {}; this.look = this.from = this.to = { ...W.LOOKS.rain }; this.k = 1; this.kd = 1; this.t = 0; this.hold = 0; this.exit = 0; this.mode = 'wait'; this.px = this.py = this.qx = this.qy = 0; this.awake = 0; this.warm = 6; this.gaps = []; this.live = false; this.lost = 0;
      const q = parseFloat(get('efb_spell_px')); if (q >= .3 && q < 1) this.quality = q;      // how sharp the hall ran smoothly last time
      this.ready = this.start(); new ResizeObserver(() => this.size()).observe(stage); document.addEventListener('visibilitychange', () => { if (!document.hidden && this.lost) this.revive(); this.wake(); });
      if (media('(hover: hover)')) window.addEventListener('pointermove', e => { this.qx = clamp(e.clientX / innerWidth * 2 - 1, -1, 1); this.qy = clamp(e.clientY / innerHeight * 2 - 1, -1, 1); this.wake(); }, { passive: true });
    }
    async start() {
      if (W.isStill()) { this.why = 'still'; return false; }
      try {
        if (!window.DecompressionStream) throw new Error('no DecompressionStream'); if (!window.HALL) throw new Error('no hall data');
        const c = this.canvas, h = new W.Hall(c); await (document.fonts ? Promise.race([document.fonts.load('700 66px Alegreya').catch(() => { }), new Promise(r => setTimeout(r, 900))]) : 0); this.hall = h; this.size(); await h.load('Alegreya, serif'); this.beat = await this.rhythm(); if (this.heavy()) { this.fail('too slow'); return false; }
        c.addEventListener('webglcontextlost', e => { e.preventDefault(); if (this.canvas === c) this.gone(); }); this.live = true; this.size(); return true;
      } catch (e) { this.fail(e.message); return false; }
    }
    /* the display's own rhythm, measured before anything is drawn: a phone in Low Power Mode shows 30 pictures a second at most, and that is no reason to draw the hall coarser */
    rhythm() { return new Promise(ok => { const g = []; let last = 0; const end = () => ok(g.length > 3 ? g.sort((a, b) => a - b)[g.length >> 1] : 17), stop = setTimeout(end, 500), f = t => { if (last) g.push(t - last); last = t; if (g.length < 7) requestAnimationFrame(f); else { clearTimeout(stop); end(); } }; requestAnimationFrame(f); }); }
    /* What does a picture cost here? Drawn and waited for before anything is shown (the first one builds the programs and does not count). Without a graphics chip even a small
       one takes more than a tenth of a second and the app would stand still: then a still picture, at once. In between, the hall starts as coarse as the device needs. */
    heavy() {
      const H = this.hall, g = H.gl, px = new Uint8Array(4), t = this.t, lo = .34, hi = Math.min(this.quality ?? this.top, this.top), one = s => { H.scale = s; const a = performance.now(); this.draw(); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); return performance.now() - a; };
      this.t = FILM.dur; one(lo); const a = Math.min(one(lo), one(lo)); let no = false;
      if (a > 110 && !this.patient) no = true;
      else if (a > 12 && hi > lo && !this.patient) { one(hi); const b = one(hi), fit = 20; if (b > fit) this.quality = Math.sqrt(clamp(lo * lo + (hi * hi - lo * lo) * (fit - a) / Math.max(1, b - a), lo * lo, hi * hi)); }
      this.t = t; H.scale = Math.min(this.quality ?? this.top, this.top); return no;
    }
    fail(why) { if (this.why === 'out') return; this.why = why; this.live = false; if (why === 'too slow') put('efb_spell_slow', (+get('efb_spell_slow') || 0) + 1); this.canvas.style.visibility = 'hidden'; this.on.fail && this.on.fail(why); if (this.mode === 'film') { this.exit = 1; this.leaving(); this.state('app'); } }
    /* iOS takes the graphics away from a page in the background now and then. The still picture stands in; the hall is built again when the app is back (three times at most). */
    gone() { this.live = false; this.lost++; this.canvas.style.visibility = 'hidden'; this.on.fail && this.on.fail('lost'); if (this.mode === 'film') { this.exit = 1; this.leaving(); this.state('app'); } if (!document.hidden) setTimeout(() => this.revive(), 1200); }
    async revive() { if (this.live || this.reviving || !this.lost || this.lost > 3 || this.why) return; this.reviving = true; const c = this.canvas.cloneNode(false); c.style.visibility = 'hidden'; this.canvas.replaceWith(c); this.canvas = c; this.lost = this.lost || 1; const ok = await this.start(); this.reviving = false; if (ok) { this.draw(); c.style.visibility = ''; this.on.back && this.on.back(); this.wake(); } }
    size() {
      const w0 = this.stage.clientWidth, h0 = this.stage.clientHeight, d = Math.min(window.devicePixelRatio || 1, 2), w = Math.max(2, Math.round(w0 * d)), h = Math.max(2, Math.round(h0 * d)); if (!this.hall || !w0) return;
      if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
      this.top = Math.min(1, Math.sqrt(1.15e6 / (w * h))); this.hall.scale = Math.min(this.quality ?? this.top, this.top); if (this.live && this.mode === 'app' && !this.raf) this.draw(); this.wake();
    }
    state(m) { this.mode = m; this.on.state && this.on.state(m); this.wake(); }
    leaving() { if (this.left) return; this.left = true; this.on.leave && this.on.leave(); }
    play(short) { this.left = false; if (!this.live) { this.exit = 1; this.leaving(); this.state('app'); return; } this.t = short ? FILM.short : 0; this.speed = short ? 1.15 : 1; this.rush = 1; this.hold = 0; this.exit = 0; this.warm = 6; this.gaps = []; this.real = this.seen = 0; this.state('film'); }
    rest() { this.t = FILM.dur; this.exit = 1; this.left = true; this.state('app'); }      // no film: the hall stands behind the app straight away
    release() { this.open = true; } skip() { this.rush = 7; }
    pause(on) { this.paused = on; this.wake(); }
    /* too slow for this device? Look at eight pictures at a time and draw the hall coarser, the lettering stays sharp. If the coarsest does not help either, a still picture takes over. */
    judge(gap, film) {
      if (this.warm > 0) { this.warm--; return false; } this.gaps.push(gap); if (this.gaps.length < 8) return false;
      const g = this.gaps.sort((a, b) => a - b)[4], most = Math.max(film ? 25 : 46, (this.beat || 17) * 1.5), set = v => { this.quality = this.hall.scale = v; put('efb_spell_px', v.toFixed(2)); this.warm = 1; }; this.gaps = []; if (g <= most) { this.bad = 0; this.was = null; return false; }
      if (!this.was || g < this.was.g * .88) this.was = { g, scale: this.hall.scale }; else if (this.hall.scale < this.was.scale * .7 && g < 45) { this.beat = g; set(this.was.scale); this.was = null; return false; }      // coarser changed nothing: it is the display's rhythm (Low Power Mode), so back to full sharpness
      if (this.hall.scale > .34) { set(Math.max(.34, this.hall.scale * clamp(Math.sqrt(most * .8 / g), .34, .88))); return false; }
      if (g > (film ? 90 : 100) && ++this.bad > (g > 140 ? 0 : 1) && !this.patient) { this.fail('too slow'); return true; } return false;
    }
    setLook(L, s = 1.1) { this.from = this.look; this.to = L; this.k = s > 0 && this.live ? 0 : 1; this.kd = s; if (this.k === 1) { this.look = L; if (this.live && this.mode === 'app') this.draw(); } this.wake(); }
    wake() { this.awake = performance.now(); if (this.live && !this.raf && !this.paused && !document.hidden && this.mode !== 'wait') { this.last = 0; this.raf = requestAnimationFrame(t => this.tick(t)); } }
    tick(now) {
      this.raf = 0; if (!this.live || this.paused || document.hidden) return;
      const film = this.mode === 'film', rest = this.mode === 'app' && this.k >= 1 && now - this.awake > (this.restAfter ?? 45000);      // the hall rests when nobody has touched the app for a while
      if (rest) return; this.raf = requestAnimationFrame(t => this.tick(t)); if (!film && this.last && now - this.last < 30) return;      // 60 pictures a second for the film, 30 behind the app
      const gap = this.last ? now - this.last : 16, dt = Math.min(gap, 100) / 1000; this.last = now;
      if (film) { this.real += Math.min(gap, 1500); this.seen += dt * 1000; if (this.real > 4000 && this.seen < this.real * .4 && !this.patient) { this.fail('too slow'); return; } }      // four seconds and hardly any film yet
      if (this.judge(gap, film)) return;
      if (film) {
        this.t += dt * (this.speed || 1) * this.rush; this.on.time && this.on.time(this.t);
        if (this.t >= FILM.dur) { this.t = FILM.dur; this.hold += dt; if (this.open) { this.leaving(); this.exit = Math.min(1, this.exit + dt / LEAVE); if (this.exit >= 1) this.state('app'); } }      // the app is not there yet: the lettering waits
      } else this.hold += dt;
      if (this.k < 1) { this.k = Math.min(1, this.k + dt / this.kd); const e = this.k * this.k * (3 - 2 * this.k); this.look = this.k < 1 ? W.blend(this.from, this.to, e) : this.to; }
      this.px += (this.qx - this.px) * .06; this.py += (this.qy - this.py) * .06; try { this.draw(); } catch (e) { this.fail('draw'); }
    }
    draw() { const c = this.canvas; if (this.hall && this.hall.ready) this.hall.draw(W.scene(this.t, { look: this.look, aspect: c.width / c.height, exit: this.exit, hold: this.hold, px: this.px, py: this.py })); }
  }
  W.Show = Show;
})();

/* ================================================================ 6  HERE: spell.js waits for this file, at a start and when the theme is picked in Settings */
if (window.SPELL) window.SPELL.hall();
