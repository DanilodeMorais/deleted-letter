import { HOLES, PAPER } from './geometry.ts';
import { LENGTH, WIDTH } from './lead.ts';
import { ROWS } from './curl.ts';

const n = (value: number): string => value.toFixed(4);
const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
const vec4 BOX=vec4(${n(PAPER.x)},${n(PAPER.y)},${n(PAPER.w)},${n(PAPER.h)});
const float HOLES=${n(HOLES)};
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);
return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
`;

/** One triangle over the whole target. uv has its origin at the top left of the paper. */
export const COVER = `${HEAD}out vec2 uv;
void main(){uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(uv*2.-1.,0,1);}`;

/** What never changes in the paper: height of the grain, its light from the left, the printed lines, slow clouds. */
export const PULP = `${HEAD}in vec2 uv;out vec4 o;uniform float size;
mat2 turn(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float strand(vec2 q,float a,float seed){q=turn(a)*q+seed;q.y+=.12*noise(q*vec2(1.7,.6));
float line=abs(noise(q*vec2(1.1,13.))-.5);return (1.-smoothstep(0.,.05,line))*smoothstep(.55,.8,noise(q*vec2(1.3,3.)+9.));}
float grain(vec2 q){
float g=.40*noise(turn(.4)*q*17.)+.42*noise(turn(1.1)*q*30.+7.)+.18*noise(q*6.3+3.);
g=(g-.5)*1.7+.5;
g+=.13*(strand(q,.35,0.)+strand(q,-.6,31.)+strand(q,1.35,67.)-strand(q,2.2,11.));
return clamp(g,0.,1.);}
float rule(float v){float d=abs(v-floor(v+.5))*size;return 1.-smoothstep(.0,1.,d-max(.5,size*.018)+.5);}
void main(){vec2 q=BOX.xy+uv*BOX.zw;float e=1./size;
float g=grain(q),slope=grain(q+vec2(e,e*.5))-grain(q-vec2(e,e*.5));
float inside=step(-.03,q.x)*step(q.x,32.03)*step(-.03,q.y)*step(q.y,32.03);
float ink=max(rule(q.x),rule(q.y))*inside*(.72+.5*g);
float cloud=.6*noise(q*.35+4.)+.4*noise(q*1.1);
o=vec4(g,.5+slope*.5,ink,cloud);}`;

/** From drawn strokes to pressed paper: depth, raised rim, light on the slopes, ink. */
export const PRESS = `${HEAD}in vec2 uv;out vec4 o;uniform sampler2D drawn,pulp;uniform vec2 texel;uniform float size;
vec2 soft(vec2 at,float r){vec2 sum=vec2(0);float all=0.;
for(int i=0;i<24;i++){float d=sqrt((float(i)+.5)/24.),a=float(i)*2.39996;float w=exp(-1.6*d*d);
sum+=w*texture(drawn,at+vec2(cos(a),sin(a))*d*r*size*texel).rg;all+=w;}return sum/all;}
void main(){vec2 far=.055*size*texel;
float deep=soft(uv,.05).r,wide=soft(uv,.2).r;
float rim=max(0.,wide*1.9-deep*1.7);
float slope=soft(uv+far*vec2(.9,.45),.07).r-soft(uv-far*vec2(.9,.45),.07).r;
vec4 p=texture(pulp,uv);
vec2 creep=(vec2(p.r,p.a)-.5)*.05*size*texel;
float ink=soft(uv+creep,.032).g;
float pool=1.-smoothstep(.24,.42,soft(uv,.15).g);
o=vec4(deep,rim,.5+slope*.5,ink*(.64+.36*pool));}`;

export const STAMPS = `${HEAD}layout(location=0)in vec4 spot;layout(location=1)in float along;
out vec2 face;out float amount,path;
void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;face=c*1.1;amount=spot.w;path=along;
float s=sin(spot.z),k=cos(spot.z);vec2 l=face*vec2(${n(LENGTH / 2)},${n(WIDTH / 2)});
vec2 q=spot.xy+vec2(l.x*k-l.y*s,l.x*s+l.y*k);
gl_Position=vec4((q-BOX.xy)/BOX.zw*2.-1.,0,1);}`;

/** The face of a lead is never even: it leaves thin tracks along the way of the hand. */
export const LEAD = `${HEAD}in vec2 face;in float amount,path;out vec4 o;
void main(){float tracks=.55+.6*noise(vec2(face.x*13.,path*.3))+.6*(noise(vec2(face.x*31.,path*.5))-.5);
float ragged=.14*(noise(vec2(path*1.7,face.x>0.?3.:9.))-.5),u=face.x+ragged;
float ends=smoothstep(-1.03,-.88,u)*(1.-smoothstep(.35,1.05,u))*(1.12-.3*u),across=max(0.,1.-face.y*face.y);
float a=amount*tracks*ends*across;
o=vec4(a+(hash(gl_FragCoord.xy+path)-.5)/255.);}`;

/** The sheet, flat or bent. Rows go from the flat part to the part in the air, so later rows are always on top. */
export const SHEET = `${HEAD}uniform vec4 view;uniform vec4 axis;uniform vec3 side[${ROWS}];uniform vec3 eye;uniform vec2 fly;uniform float fall;uniform vec4 box;
out vec2 q;out vec3 up;out float high;
void main(){int row=gl_VertexID>>1;float across=float(gl_VertexID&1);high=0.;up=vec3(0,0,1);
vec3 p;
if(axis.z==axis.w){vec2 c=vec2(across,float(row)/${n(ROWS - 1)});q=box.xy+c*box.zw;p=vec3(q,0);}
else{vec2 a=axis.xy,b=vec2(-a.y,a.x);vec3 s=side[row];
float m=mix(axis.z,axis.w,float(row)/${n(ROWS - 1)}),k=mix(-40.,40.,across);
q=a*m+b*k;p=vec3(a*s.x+b*k,s.y);
up=vec3(-a*sin(s.z),cos(s.z));
vec2 r=p.xy-eye.xy;float c=cos(fly.x),d=sin(fly.x);p.xy=eye.xy+vec2(r.x*c-r.y*d,r.x*d+r.y*c);
high=p.z;
if(fall>0.)p=vec3(p.xy+p.z*vec2(.5,.34),0);}
float w=1.-p.z/eye.z;p.xy=eye.xy*w+p.xy-eye.xy;
gl_Position=vec4(p.xy*view.xy+view.zw*w,0,w);}`;

const EDGE = `float cut(float x){return HOLES+(noise(vec2(x*7.,2.))-.5)*.13+.05*smoothstep(.2,.3,abs(fract(x*2.2)-.5));}
float edge(vec2 q,float top){
if(q.x>-.5&&q.x<32.5&&q.y>-.8&&q.y<32.5)return .3;
float wave=(noise(vec2(q.y*.7,1.))-.5)*.05+(noise(vec2(q.y*9.,5.))-.5)*.012,wave2=(noise(vec2(q.x*.6,8.))-.5)*.05+(noise(vec2(q.x*9.,3.))-.5)*.012;
vec2 a=q-BOX.xy,b=BOX.xy+BOX.zw-q;
float d=min(min(a.x,b.x)+wave,b.y+wave2);
return min(d,q.y-(top>-2.?cut(q.x):top-wave2));}
`;

export const FACE = `${HEAD}${EDGE}
in vec2 q;in vec3 up;in float high;out vec4 o;
uniform sampler2D pulp,marks,lead;uniform float top,size,fade,fall,flying,rubbed;
void main(){
float d=edge(q,top>0.?HOLES:BOX.y);
float alpha=clamp(d/max(fwidth(d),1e-5)+.5,0.,1.)*fade*step(-.12,d);
float turned=up.z/max(fwidth(up.z),1e-5);
if(flying>0.&&abs(up.z)<.98)alpha*=clamp(abs(turned)*.6,0.,1.);
if(alpha<=.002)discard;
if(fall>0.){o=vec4(smoothstep(.0,1.2,high)*mix(.46,.13,smoothstep(0.,34.,high))*fade);return;}
vec2 uv=(q-BOX.xy)/BOX.zw;
vec4 p=texture(pulp,uv),k=texture(marks,uv);
bool back=up.z<0.;
vec3 c=vec3(.955,.972,.99)*(1.+.022*(p.a-.5));
vec3 lines=vec3(.60,.755,.91);
float e=rubbed*texture(lead,uv).r,relief=(p.g-.5)*.11+(k.b-.5)*(.062+.058*top*(1.-rubbed)-.045*e);
if(back){
c*=.985+(p.g-.5)*.1-(k.b-.5)*.2;
c=mix(c,lines,p.b*.24);c=mix(c,vec3(.36,.47,.80),k.a*.3);c=mix(c,vec3(.62,.64,.67),e*.16);
}else{
c=mix(c,lines,p.b*.62);
c*=1.+relief;
if(top<=0.){
float s=q.y-(q.y<1.?cut(q.x):HOLES);
c*=1.-.2*exp(-max(s,0.)*7.)*step(0.,s);
float strip=clamp(-s*size+.5,0.,1.);
vec3 glue=vec3(.94,.957,.975)*(1.+(p.g-.5)*.11)*(1.+.035*smoothstep(-.09,.0,s));
glue*=1.-.08*(1.-smoothstep(-.1,.5,q.y-BOX.y));
c=mix(c,glue,strip);}
if(e>.003){
float ground=.5+(p.r-.5)*.86+k.g*.4-k.r*1.3;
float reach=mix(.88,.05,pow(e,.7));
float held=smoothstep(reach-.34,reach+.42,ground);
float dark=held*(.30+.62*e)*(1.+.5*k.g);
dark+=e*(.03+.3*e*(1.-smoothstep(.0,.3,k.r)))*(1.-held);
float shine=smoothstep(.3,.9,dark)*(.075*(1.-smoothstep(-2.,30.,q.x+q.y*.4))+.13*(p.g-.5)+.05*(k.b-.5));
vec3 stone=mix(vec3(.50,.512,.53),vec3(.272,.282,.299),dark)+shine*vec3(.97,1.,1.05);
c=mix(c,stone,clamp(dark*1.16,0.,.94));
}
float ink=smoothstep(.12,.44,k.a)*(.86+.28*(p.r-.4));
vec3 pen=mix(vec3(.13,.235,.65),vec3(.035,.075,.36),smoothstep(.62,.95,k.a));
// Over graphite the ink dries pale, so that it can be read and still leaves the white to what was pressed.
pen=mix(pen,vec3(.50,.61,.92)*(1.+.12*(p.r-.5)),smoothstep(.1,.5,e));
c=mix(c,vec3(.93)*pen*1.05+pen*.06,clamp(ink,0.,.97));
}
c*=1.025-.05*smoothstep(-2.,34.,q.x)-.018*smoothstep(8.,34.,q.y);
if(flying>0.){vec3 n=back?-up:up;float lit=dot(n,normalize(vec3(-.55,-.3,.78)));
c*=mix(1.,back?.90+.14*lit:.74+.29*lit/.78,smoothstep(0.,.6,high));
if(back)c+=vec3(.05,.055,.06)*max(0.,dot(up,normalize(vec3(-.4,-.4,-.4))))*.5;}
else{
if(top>0.){
float hole=(1.-smoothstep(.12,.2,abs(fract(q.x*2.2)-.5)))*(1.-smoothstep(.03,.075,abs(q.y-HOLES-.05)));
c*=1.-.3*hole;}
}
c*=1.-.09*exp(-max(d,0.)*size/2.2);
o=vec4(c*alpha,alpha);}`;

/** Under everything: the other sheets of the pad and the shadow of the pad on the table. */
export const PAD = `${HEAD}${EDGE}
in vec2 uv;out vec4 o;uniform vec4 view;uniform vec2 pixels;uniform float size;
float block(vec2 q,vec2 grow){vec2 h=BOX.zw*.5+grow,d=abs(q-BOX.xy-BOX.zw*.5)-h;return length(max(d,0.))+min(max(d.x,d.y),0.);}
void main(){vec2 q=((gl_FragCoord.xy/pixels*2.-1.)-view.zw)/view.xy;
if(edge(q,BOX.y)>=.3){o=vec4(.9,.92,.945,1);return;}
float near=block(q-vec2(.22,.26),vec2(-.1)),far=block(q-vec2(1.,.85),vec2(-.5));
float a=.34*(1.-smoothstep(-.05,.42,near))+.17*pow(1.-smoothstep(-1.,2.7,far),1.6);
a=clamp(a,0.,1.);
vec4 c=vec4(vec3(.17,.21,.28)*a,a);
for(int i=5;i>0;i--){float f=float(i);vec2 off=vec2(.045,.058)*f+vec2(hash(vec2(f,1.))-.5,hash(vec2(f,7.))-.5)*.03;
float d=edge(q-off,BOX.y);float in1=clamp(d*size+.5,0.,1.);
vec3 s=vec3(.90,.92,.945)*(1.-.028*f)*(1.-.2*exp(-max(d,0.)*size/1.1));
c=mix(c,vec4(s,1.),in1);}
o=c;}`;

export const BLUR = `${HEAD}in vec2 uv;out vec4 o;uniform sampler2D image;uniform vec2 way;
void main(){float sum=0.,all=0.;for(int i=-7;i<=7;i++){float w=exp(-float(i*i)/22.);sum+=w*texture(image,uv+way*float(i)).r;all+=w;}o=vec4(sum/all);}`;

/** The shadow of the sheet in the air, over the pad and over the table. */
export const SHADE = `${HEAD}in vec2 uv;out vec4 o;uniform sampler2D image;
void main(){float a=texture(image,uv).r;o=vec4(vec3(.17,.21,.28)*a,a);}`;
