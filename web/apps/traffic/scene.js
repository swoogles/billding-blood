// Draws the highway at dusk with WebGL2. Where each car is comes from one small list a step; the graphics chip looks up
// the road and works out the rest, so nothing here is done car by car.
import { STRETCH, ground, spot } from '/road.js'

const WIDE = 2048 // of the texture that has the road's points
const LAMPS = 8 // pieces of road from one street lamp to the next

const COMMON = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D road;
uniform mat4 seen;
uniform vec3 eye;
uniform float pieces, segment, focal, haze, part, now, wet;
const vec2 SUN = vec2(-.8,.6);
vec3 sky(vec3 d) {
  float h = max(d.z,0.), s = max(dot(normalize(d.xy+1e-5),SUN),0.);
  vec3 low = mix(vec3(.17,.11,.21),vec3(1.05,.42,.13),pow(s,4.));
  vec3 c = mix(low,vec3(.13,.09,.22),smoothstep(0.,.2,h));
  c = mix(c,vec3(.018,.026,.075),smoothstep(.1,.65,h));
  // Under rain clouds the sunset is only a glow.
  return mix(c,vec3(.075,.085,.115)+c*.16,wet*.88);
}
vec3 air(vec3 c, vec3 p) {
  float far = length(p);
  return mix(sky(vec3(p.xy/far,.03))*.5,c,exp(-far/haze));
}
float hash(vec2 p) { p = fract(p*vec2(.1031,.1030)); p += dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
`
const PLACE = `
vec4 data(float i) { int k = int(clamp(i,0.,pieces-1.)); return texelFetch(road,ivec2(k%${WIDE},k/${WIDE}),0); }
vec3 point(float i) { return data(i).xyz; }
// How deep the road is there, and the other thing its points say (road.js).
vec2 extra(float i) { float w = data(i).w, d = floor(w/256.); return vec2(d/10.,w-d*256.-32.); }
// A place on the road from where we are, and which way the road runs there (road.js has the same).
void place(float along, float x, out vec3 p, out vec3 way, out vec3 right) {
  float k = floor(along), t = along-k;
  vec3 z = point(k-1.), a = point(k), b = point(k+1.), c = point(k+2.);
  way = normalize(mix(b-z,c-a,t));
  right = normalize(vec3(way.y,-way.x,0.));
  p = mix(a-eye,b-eye,t) + right*x;
}
float lamplight(float along, float x) {
  float a = (fract(along/${LAMPS}.+.5)-.5)*${LAMPS}.*segment, b = abs(x)-5.5;
  return exp(-a*a/210.-b*b/110.);
}
`
const GROUND = `float ground(vec2 p) { return 22.*sin(p.x*.0011+1.3)*cos(p.y*.0009+.4)+9.*sin(p.x*.0031+p.y*.0022); }\n`
// The same for every car, whatever is being drawn of it.
const CAR = `
layout(location=1) in vec4 where;
layout(location=2) in vec4 what;
float kind, state, luck, along, across, size;
vec3 at, way, right;
void car() {
  luck = fract(what.x);
  float code = floor(what.x);
  kind = mod(code,8.);
  state = floor(code/8.);
  along = where.x+(where.y+where.z*part)/segment;
  across = where.w-what.w*(1.-part);
  size = kind < .5 ? 4.6 : kind < 1.5 ? 5.8 : kind < 2.5 ? 16. : what.z;
  place(along,across,at,way,right);
  way *= what.y;
  right *= what.y;
  // Turned a little while it changes lanes.
  float turn = abs(where.z) > .3 ? what.w/where.z : 0.;
  way = normalize(way+right*turn);
  right = normalize(vec3(way.y,-way.x,0.));
}
bool braking() { return mod(state,2.) > .5; }
bool blinks(float side) { return fract(now*1.4+luck) < .5 && mod(floor(state/(side > 0. ? 4. : 2.)),2.) > .5; }
`

// Puts a light `high` over the road at p, or where its reflection meets the wet road. That's a little nearer, so the road doesn't hide
// the end of the streak.
const MIRROR = high => `if (mirror > .5) {
        if (p.z > -.2) { gl_Position = vec4(2.,2.,2.,1.); return; }
        float eye_ = -p.z; p.z -= ${high}; p *= eye_/(eye_+${high})*.86;
      } else p.z += ${high};`

const SHADERS = {
  sky: [`out vec2 v;
    void main() { v = vec2(gl_VertexID%2,gl_VertexID/2)*4.-1.; gl_Position = vec4(v,1.,1.); }`,
  `in vec2 v; out vec4 c;
    uniform vec3 ahead, side, up; uniform vec2 slope; uniform float lift;
    float puff(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y); }
    void main() {
      vec3 d = normalize(ahead+side*v.x*slope.x+up*(v.y-lift)*slope.y);
      vec3 col = sky(d);
      if (d.z > .015) {
        vec2 p = d.xy/(d.z+.12);
        float cloud = smoothstep(.52,.95,puff(p*vec2(1.1,2.6)+now*.004)*.6+puff(p*vec2(3.,7.)+4.)*.4)*smoothstep(.015,.12,d.z);
        float lit = pow(max(dot(normalize(d.xy),SUN),0.),2.);
        col = mix(col,mix(vec3(.10,.075,.15),vec3(.95,.34,.2),lit)*(1.-.6*smoothstep(.1,.6,d.z)),cloud*.7);
        vec2 q = d.xy/(1.+d.z)*170.; vec2 cell = floor(q);
        float star = step(.988,hash(cell+50.))*smoothstep(.35,.05,length(fract(q)-.5));
        col += star*smoothstep(.18,.6,d.z)*(1.-cloud)*(1.-wet)*.7;
      }
      c = vec4(col,1.);
    }`],
  land: [`${GROUND}
    layout(location=0) in vec2 spot; out vec3 p; out vec2 w;
    void main() {
      vec2 off = spot; w = eye.xy+off;
      float far = length(off);
      p = vec3(off,ground(w)-1.5-far*.0025-eye.z);
      gl_Position = seen*vec4(p,1.);
    }`,
  `in vec3 p; in vec2 w; out vec4 c;
    float puff(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y); }
    void main() {
      vec2 turned = mat2(.94,-.34,.34,.94)*w;
      float field = hash(floor(turned/vec2(170.,110.))), rough = puff(w*.02)*.6+puff(w*.11)*.4;
      vec3 col = mix(vec3(.030,.052,.050),vec3(.080,.070,.052),field)*(.65+.7*rough);
      c = vec4(air(col,p),1.);
    }`],
  road: [`${PLACE}
    layout(location=0) in vec3 span; out vec3 p; out vec2 v; out float down, past; flat out float ramp;
    void main() {
      int corner = gl_VertexID%6, strip = gl_VertexID/6;
      float end = corner == 1 || corner == 2 || corner == 4 ? 1. : 0., over = corner == 2 || corner == 4 || corner == 5 ? 1. : 0.;
      int k = strip+int(over);
      // Down one side, across the top, up the other side and back underneath.
      ramp = span.z;
      float x = (k == 0 || k == 1 || k == 4 ? -1. : 1.)*(ramp > .5 ? 3.2 : 18.6);
      down = k == 0 || k > 2 ? 1. : 0.;
      v = vec2(span.x+span.y*end,x);
      vec2 more = extra(v.x);
      past = ramp > .5 ? more.y : 1000.;
      vec3 way, right;
      place(v.x,x,p,way,right);
      p.z -= down*more.x;
      // A ramp is over the edge of the road beside it, not in it.
      gl_Position = seen*vec4(p*(1.-min(ramp,1.)*.0004),1.);
    }`,
  `${PLACE}
    in vec3 p; in vec2 v; in float down, past; flat in float ramp; out vec4 c;
    float puff(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y); }
    float line(float x, float half_) { float w = fwidth(v.y)*.75; return smoothstep(half_+w,max(half_-w,0.),abs(x))*min(1.,half_/w); }
    void main() {
      float x = abs(v.y), far = length(p);
      if (past+v.y < -.6) discard;
      vec3 col = vec3(.040,.042,.054);
      if (down > .001) { c = vec4(air(vec3(.05,.045,.06)*(1.-down*.7),p),1.); return; }
      float speckle = hash(floor(vec2(v.x*segment,v.y)*26.));
      col *= .95+.1*speckle*exp(-far*.06);
      float metres = v.x*segment;
      if (ramp > .5) {
        float out_ = smoothstep(.2,1.2,past+v.y);
        col += (v.y < 0. ? vec3(.40,.36,.24) : vec3(.34))*line(x-2.3,.1)*out_;
        col = mix(col,vec3(.13,.12,.15),smoothstep(2.8,2.9,x)*out_);
        // The one everyone has been sent down has arrows painted on it.
        if (ramp > 1.5) col += vec3(.75,.30,.04)*step(fract(metres/9.-x*.12),.3)*step(x,1.7)*smoothstep(.2,1.2,past+v.y);
      } else {
      float dash = smoothstep(.0,.03,fract(metres/12.))*smoothstep(.36,.33,fract(metres/12.));
      dash = mix(dash,.33,clamp(fwidth(metres)*.12,0.,1.));
      float lanes = 0.;
      for (int i = 1; i < 4; i++) lanes += line(x-2.5-3.6*float(i),.09)*dash;
      col += vec3(.36,.36,.38)*lanes;
      col += vec3(.40,.36,.24)*line(x-2.3,.1)+vec3(.34)*line(x-17.1,.1);
      // The wall down the middle, and one along each side.
      col = mix(col,vec3(.13,.12,.14),line(x,.42));
      col = mix(col,vec3(.11,.105,.13),smoothstep(18.1,18.2,x));
      }
      col *= 1.-.45*wet;
      float light = lamplight(v.x,v.y)*(ramp > .5 ? .7 : 1.);
      col += col*light*vec3(6.6,4.3,2.2)+vec3(.030,.017,.006)*light;
      if (wet > 0.) {
        // Water lies in patches, and gives back the sky and the lamps.
        vec3 d = p/far;
        float pool = smoothstep(.35,.75,puff(vec2(metres*.09,v.y*.5))*.65+puff(vec2(metres*.5,v.y*1.7))*.35);
        float shine = (.05+.75*pow(1.-max(-d.z,0.),4.))*(.45+.55*pool)*wet;
        col = mix(col,sky(vec3(d.xy,max(-d.z,.02)))*1.1+vec3(.20,.115,.045)*light*(.4+.6*pool),shine);
      }
      c = vec4(air(col,p),1.);
    }`],
  props: [`${PLACE}${GROUND}
    layout(location=0) in vec4 corner; layout(location=1) in vec4 where; layout(location=2) in vec4 how;
    out vec3 p, n, box; flat out vec2 luck; flat out float tree; out vec3 size;
    void main() {
      tree = how.z; luck = vec2(how.w,hash(where.xy)); size = vec3(where.zw,how.x);
      float c = cos(how.y), s = sin(how.y);
      vec3 q = corner.xyz; if (tree > .5 && tree < 1.5 && q.z > .5) q.xy *= .04;
      box = q*size;
      p = vec3(mat2(c,s,-s,c)*box.xy+where.xy-eye.xy,ground(where.xy)-3.+box.z-eye.z);
      int face = int(corner.w);
      n = face == 0 ? vec3(1,0,0) : face == 1 ? vec3(-1,0,0) : face == 2 ? vec3(0,1,0) : face == 3 ? vec3(0,-1,0) : vec3(0,0,1);
      gl_Position = seen*vec4(p,1.);
    }`,
  `in vec3 p, n, box; flat in vec2 luck; flat in float tree; in vec3 size; out vec4 c;
    void main() {
      if (tree > 1.5) { c = vec4(air(vec3(.10,.092,.115)*(.75+n.x*.2+n.y*.15)*(.35+.65*box.z/size.z),p),1.); return; }
      if (tree > .5) { c = vec4(air(vec3(.014,.030,.027)*(.5+box.z/size.z+n.x*.2),p),1.); return; }
      vec3 col = mix(vec3(.05,.045,.065),vec3(.085,.06,.06),luck.y)*(1.+n.y*.25-n.x*.25);
      if (n.z < .5) {
        vec2 w = vec2(abs(n.x) > .5 ? box.y : box.x,box.z)/vec2(3.4,3.6), cell = floor(w), f = fract(w);
        float on = step(.60+.25*luck.y,hash(cell+floor(luck*900.)+n.xy*17.));
        float pane = step(.18,f.x)*step(f.x,.82)*step(.25,f.y)*step(f.y,.80);
        float blur = clamp(max(fwidth(w.x),fwidth(w.y))*1.6-.35,0.,1.);
        vec3 glow = mix(vec3(1.,.66,.30),vec3(.72,.83,1.),step(.78,hash(cell.yx+7.+luck.x*50.)));
        col += mix(glow*on*pane,vec3(.9,.66,.4)*.13*(1.-luck.y*.5),blur)*.85*step(4.,box.z);
      } else col *= .6;
      c = vec4(air(col,p),1.);
    }`],
  posts: [`${PLACE}
    layout(location=0) in vec4 corner; layout(location=1) in vec2 lamp; out vec3 p; out float lit;
    void main() {
      vec3 at, way, right;
      place(lamp.x*${LAMPS}.,0.,at,way,right);
      if (extra(lamp.x*${LAMPS}.).y > .5 && lamp.y < .5) { gl_Position = vec4(2.,2.,2.,1.); return; }
      int piece = int(corner.w);
      // A post, and an arm to each side.
      vec3 q = corner.xyz;
      vec3 b = piece == 0 ? vec3(q.x*.22,q.y*.22,q.z*11.) : vec3(q.x*6.4,q.y*.14,10.9+q.z*.14);
      // On a ramp there's one at the side, leaning over it.
      if (lamp.y > .5) b = piece == 0 ? vec3(3.05+q.x*.18,q.y*.18,q.z*8.) : vec3(2.3+q.x*1.6,q.y*.12,7.9+q.z*.12);
      lit = piece == 0 ? .5 : 1.;
      p = at+right*b.x+way*b.y+vec3(0,0,b.z);
      gl_Position = seen*vec4(p,1.);
    }`,
  `in vec3 p; in float lit; out vec4 c; void main() { c = vec4(air(vec3(.13,.11,.12)*lit,p),1.); }`],
  lamps: [`${PLACE}
    uniform float ramp, mirror; out vec4 tint;
    void main() {
      vec3 p, way, right;
      float along = float(gl_VertexID/2)*${LAMPS}.;
      place(along,ramp > .5 ? 1.6 : gl_VertexID%2 == 0 ? 3.1 : -3.1,p,way,right);
      vec2 more = extra(along);
      if (ramp < .5 ? more.y > .5 : gl_VertexID%2 > 0 || more.y < 4.) { gl_Position = vec4(2.,2.,2.,1.); return; }
      ${MIRROR('(ramp > .5 ? 7.85 : 10.85)')}
      float far = length(p), wide = 5.*focal/far;
      gl_Position = seen*vec4(p,1.);
      gl_PointSize = clamp(wide,1.6,150.);
      tint = vec4(1.,.62,.27,1.)*(.07+.73*smoothstep(2.,18.,wide))*exp(-far/haze);
      if (mirror > .5) { gl_PointSize = clamp(wide*3.,4.,260.); tint *= .30*wet*smoothstep(5.,28.,wide); }
    }`, `GLOW`],
  cars: [`${PLACE}${CAR}
    layout(location=0) in vec4 corner; layout(location=3) in vec4 face;
    out vec3 p, n, paint, local; flat out float look, bright; out float lit;
    vec3 color(float l) {
      return l < .24 ? vec3(.62,.63,.66) : l < .42 ? vec3(.035,.037,.045) : l < .58 ? vec3(.23,.24,.27) : l < .70 ? vec3(.38,.035,.04)
        : l < .84 ? vec3(.04,.10,.28) : l < .91 ? vec3(.03,.17,.15) : l < .96 ? vec3(.55,.27,.05) : vec3(.62,.48,.13);
    }
    void main() {
      car();
      if (abs(face.w-kind) > .5) { gl_Position = vec4(2.,2.,2.,1.); return; }
      vec3 q = corner.xyz;
      if (kind > 2.5) q.y *= size;
      look = corner.w;
      local = q;
      vec3 up = cross(right,way);
      p = at+right*q.x+way*q.y+up*q.z;
      n = right*face.x+way*face.y+up*face.z;
      paint = color(luck);
      bright = look == 4. ? (braking() ? 1. : .28) : 1.;
      lit = lamplight(along,across);
      gl_Position = seen*vec4(p,1.);
    }`,
  `in vec3 p, n, paint, local; flat in float look, bright; in float lit; out vec4 c;
    void main() {
      vec3 m = normalize(n), d = normalize(p);
      if (look == 3.) { c = vec4(1.,.95,.82,1.); return; }
      if (look == 4.) { c = vec4(vec3(1.,.05,.03)*bright,1.); return; }
      vec3 base = look == 1. ? vec3(.012,.015,.022) : look == 2. ? vec3(.016) : look == 5. ? mix(vec3(.42),paint,.25) : paint;
      if (look == 6.) base = fract((local.x+local.z*1.5)*.9+local.y*.3) < .5 ? vec3(.9,.34,.03) : vec3(.75);
      vec3 light = vec3(.17,.16,.25)*(.6+.4*m.z)+vec3(.55,.24,.10)*max(dot(m,normalize(vec3(SUN,.12))),0.)+vec3(1.5,.92,.45)*lit*max(m.z*.8+.25,0.);
      vec3 back = reflect(d,m);
      float shine = look == 2. || look == 5. || look == 6. ? .04 : mix(look == 1. ? .16 : .07,.9,pow(1.-max(dot(-d,m),0.),4.));
      vec3 col = base*light+sky(vec3(back.xy,abs(back.z)))*shine*(look == 1. ? 1. : .7);
      c = vec4(air(col,p),1.);
    }`],
  beams: [`${PLACE}${CAR}
    out vec2 v; flat out vec3 how;
    void main() {
      car();
      if (kind > 2.5) { gl_Position = vec4(2.,2.,2.,1.); return; }
      int corner = gl_VertexID%6, strip = gl_VertexID/6;
      float end = corner == 1 || corner == 2 || corner == 4 ? 1. : 0., over = corner == 2 || corner == 4 || corner == 5 ? 1. : 0.;
      float from = -size*.5-7., to = size*.5+30.;
      v = vec2(mix(from,to,(float(strip)+end)/4.),(over-.5)*8.6);
      vec3 p, w, r;
      place(along+v.x*what.y/segment,across+v.y*what.y,p,w,r);
      p.z += .06;
      how = vec3(size*.5,braking() ? 1. : .22,exp(-length(p)/500.));
      gl_Position = seen*vec4(p,1.);
    }`,
  `in vec2 v; flat in vec3 how; out vec4 c;
    void main() {
      float a = v.x-how.x, b = -v.x-how.x, spread = .9+max(a,0.)*.09;
      float l = (v.y-.65)/spread, r = (v.y+.65)/spread;
      float front = a > 0. ? (exp(-l*l)+exp(-r*r))*smoothstep(0.,4.,a)*exp(-a*.085) : 0.;
      float back = b > -.4 ? exp(-(b+.4)*.55-v.y*v.y*.45)*how.y : 0.;
      float edge = smoothstep(4.3,3.,abs(v.y));
      c = vec4((vec3(.30,.27,.21)*front+vec3(.50,.022,.012)*back)*edge*how.z,1.);
    }`],
  lights: [`${PLACE}${CAR}
    uniform float mirror; out vec4 tint;
    void main() {
      car();
      int i = gl_VertexID;
      float s = i%2 == 0 ? 1. : -1.;
      bool front = i < 2 || i == 4;
      vec3 up = cross(right,way), out_ = front ? way : -way, color;
      float high = kind > 1.5 ? 1. : .7, half_ = kind > 1.5 ? 1.05 : .72, big;
      if (kind > 2.5) {
        // A barrier flashes amber at both ends, one side and then the other.
        high = 1.5; half_ = 1.2; big = 3.6;
        color = vec3(1.,.55,.05)*(fract(now*1.1+(s > 0. ? .5 : 0.)) < .5 && i < 4 ? 1.4 : 0.);
        out_ = -normalize(at);
      } else if (i < 2) { big = 2.6; color = vec3(1.,.90,.70); }
      else if (i < 4) { big = braking() ? 2.7 : 1.5; color = vec3(1.,.045,.025)*(braking() ? 1.25 : .5); }
      else {
        s = blinks(1.) ? 1. : -1.;
        big = 2.; color = vec3(1.,.5,.04)*(blinks(1.) || blinks(-1.) ? 1.2 : 0.);
        half_ += .12;
      }
      vec3 p = at+way*(front ? .5 : -.5)*size+right*half_*s;
      if (mirror > .5) { ${MIRROR('high')} } else p += up*high;
      if (i >= 4 && blinks(1.) && blinks(-1.)) { p = at+way*(front ? .5 : -.5)*size+up*(high+.5); big = 4.; }
      float far = length(p), facing = smoothstep(-.12,.35,dot(out_,-p/far)), wide = big*focal/far;
      if (mirror < .5) p *= 1.-min(.35/far,.3);
      gl_Position = seen*vec4(p,1.);
      gl_PointSize = clamp(wide,3.,90.);
      // From far away a light is smaller than a dot, so it's a fainter one.
      tint = vec4(color,1.)*facing*mix(1.15,1.,smoothstep(1.,9.,wide))*exp(-far/haze/3.);
      if (mirror > .5) { gl_PointSize = clamp(wide*4.5,4.,220.); tint *= .55*wet*smoothstep(3.,16.,wide); }
      if (dot(tint.rgb,vec3(1.)) < .008) gl_Position = vec4(2.,2.,2.,1.);
    }`, `GLOW`],
  rain: [`out float lit;
    void main() {
      float id = float(gl_VertexID/2), tail = float(gl_VertexID%2);
      vec3 box = vec3(34.,34.,22.), start = vec3(hash(vec2(id,1.3)),hash(vec2(id,7.7)),hash(vec2(id,3.1)));
      // Drops stay where they are as we move through them, and blow a little sideways.
      vec3 fall = vec3(2.2,1.1,-(17.+4.*start.x));
      vec3 p = (fract(start+(fall*now-mod(eye,box))/box)-.5)*box-fall*tail*.05;
      lit = (1.-smoothstep(5.,17.,length(p)))*smoothstep(.4,1.5,length(p));
      gl_Position = seen*vec4(p,1.);
    }`, `in float lit; out vec4 c; void main() { c = vec4(vec3(.30,.32,.37)*lit*wet,1.); }`],
  ring: [`${PLACE}${CAR}
    out vec2 v;
    void main() {
      car();
      v = vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.;
      float big = max(size*.75,18.*length(at)/focal);
      gl_Position = seen*vec4(at+right*v.x*big+way*v.y*big+vec3(0,0,.12),1.);
    }`,
  `in vec2 v; out vec4 c;
    void main() { float r = length(v), w = fwidth(r); float a = smoothstep(.80-w,.80+w,r)*smoothstep(1.,1.-2.*w,r); c = vec4(vec3(.35,.95,1.)*a,1.); }`],
}
const GLOW = `in vec4 tint; out vec4 c; uniform float mirror;
  void main() {
    // On a wet road a light is a streak towards whoever is looking.
    if (mirror > .5) { vec2 q = (gl_PointCoord-.5)*2.; q.x *= 4.; if (q.y < 0.) q.y *= 3.5; float f = max(0.,1.-length(q)); c = vec4(tint.rgb*f*f*1.5,1.); return; }
    float r = length(gl_PointCoord-.5)*2., f = max(0.,1.-r); c = vec4(mix(tint.rgb,vec3(dot(tint.rgb,vec3(.5))),smoothstep(.72,1.,f)*.5)*(f*f*f*.75+smoothstep(.70,.92,f)*.9),1.); }`

// A box whose top may be smaller than its bottom, for every part of a car.
function box(out, kind, look, [x0, x1, y0, y1, z0], [X0, X1, Y0, Y1, z1]) {
  const a = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [X0, Y0, z1], [X1, Y0, z1], [X1, Y1, z1], [X0, Y1, z1]]
  for (const f of [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]]) {
    const [p, q, , s] = f.map(i => a[i]), u = q.map((v, i) => v - p[i]), w = s.map((v, i) => v - p[i])
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1
    for (const i of [0, 1, 2, 0, 2, 3]) out.push(...a[f[i]], look, ...n.map(v => v / l), kind)
  }
}
const same = (w, y0, y1, z0, z1, k = 1) => [[-w, w, y0, y1, z0], [-w * k, w * k, y0, y1, z1]]
function wheels(out, kind, w, r, ...ys) {
  for (const y of ys) for (const s of [-1, 1]) for (const [k, b, t] of [[1, .28, .72], [.62, 0, 1]]) {
    const x0 = s > 0 ? w - .22 : -w, x1 = s > 0 ? w : -w + .22
    box(out, kind, 2, [x0, x1, y - r * k, y + r * k, r * 2 * b], [x0, x1, y - r * k, y + r * k, r * 2 * t])
  }
}
// x to the right, y forwards, z up, in metres.
function vehicles() {
  const out = []
  // Paint is 0, glass 1, tyres 2, headlights 3, tail lights 4, a trailer 5 and stripes 6.
  box(out, 0, 0, [-.88, .88, -2.2, 2.2, .26], [-.92, .92, -2.3, 2.28, .58])
  box(out, 0, 0, [-.92, .92, -2.3, 2.28, .58], [-.84, .84, -2.2, 2.05, .92])
  box(out, 0, 1, [-.80, .80, -1.75, 1.05, .92], [-.62, .62, -1.05, .25, 1.40])
  box(out, 0, 0, [-.62, .62, -1.05, .25, 1.40], [-.58, .58, -.98, .16, 1.45])
  wheels(out, 0, .93, .33, -1.4, 1.4)
  for (const s of [-1, 1]) {
    box(out, 0, 3, [s * .68 - .17, s * .68 + .17, 2.1, 2.31, .60], [s * .68 - .15, s * .68 + .15, 2.05, 2.24, .74])
    box(out, 0, 4, [s * .70 - .18, s * .70 + .18, -2.33, -2.1, .62], [s * .70 - .16, s * .70 + .16, -2.28, -2.1, .80])
  }
  box(out, 1, 0, [-.96, .96, -2.88, 2.85, .32], [-.98, .98, -2.9, 2.75, 1.05])
  box(out, 1, 0, [-.98, .98, -2.9, 1.1, 1.05], [-.86, .86, -2.8, 1.0, 2.12])
  box(out, 1, 1, [-.94, .94, 1.1, 2.3, 1.05], [-.84, .84, 1.0, 1.35, 2.02])
  wheels(out, 1, .99, .36, -1.8, 1.8)
  for (const s of [-1, 1]) {
    box(out, 1, 3, [s * .74 - .16, s * .74 + .16, 2.6, 2.88, .66], [s * .74 - .15, s * .74 + .15, 2.6, 2.84, .86])
    box(out, 1, 4, [s * .86 - .09, s * .86 + .09, -2.94, -2.7, .9], [s * .84 - .09, s * .84 + .09, -2.93, -2.7, 1.5])
  }
  box(out, 2, 5, ...same(1.27, -8, 4.1, 1.15, 3.95))
  box(out, 2, 2, ...same(.9, -7.8, 6.6, .55, 1.15))
  box(out, 2, 0, ...same(1.2, 5.0, 8, .55, 1.9))
  box(out, 2, 1, [-1.19, 1.19, 5.0, 7.98, 1.9], [-1.1, 1.1, 5.0, 7.6, 2.75])
  box(out, 2, 0, [-1.1, 1.1, 5.0, 7.6, 2.75], [-1.0, 1.0, 5.1, 6.6, 3.5])
  wheels(out, 2, 1.25, .5, -7, -5.8, 4.9, 7)
  for (const s of [-1, 1]) {
    box(out, 2, 3, ...same(.2, 7.9, 8.04, .8, 1.02).map(b => [b[0] + s * .92, b[1] + s * .92, ...b.slice(2)]))
    box(out, 2, 4, ...same(.2, -8.05, -7.9, .95, 1.13).map(b => [b[0] + s * 1.0, b[1] + s * 1.0, ...b.slice(2)]))
  }
  box(out, 3, 6, [-1.5, 1.5, -.5, .5, 0], [-1.3, 1.3, -.495, .495, 1.25])
  return new Float32Array(out)
}

// A ramp has lamps of its own once it's clear of the roads'.
const lampOn = (road, i) => road.points[i * 4 + 3] % 256 - 32 >= 4

// What holds up the ring road, in the same shape as the houses and trees: two under each deck, wherever they'd stand on nothing but grass.
function pillars(road) {
  const taken = new Set(), key = (x, y) => Math.floor(x / 12) * 100003 + Math.floor(y / 12), out = []
  for (const r of road.roads) {
    if (r === road.roads[1]) continue
    for (let i = r.first; i < r.first + r.n; i++) for (const off of r.ramp ? [0] : [-12, 0, 12]) for (const part of [0, .5]) {
      const [x, y] = spot(road, i + part, off).at
      for (const dx of [-8, 0, 8]) for (const dy of [-8, 0, 8]) taken.add(key(x + dx, y + dy))
    }
  }
  const ring = road.roads[1]
  for (let i = ring.first + 4; i < ring.first + ring.n; i += 6) for (const side of [-10, 10]) {
    const { at: [x, y, z], way } = spot(road, i, side)
    if (!taken.has(key(x, y))) out.push(x, y, 2.4, 1.6, z - 1.4 - ground(x, y) + 3, -Math.atan2(way[1], way[0]) + Math.PI / 2, 2, 0)
  }
  return out
}

export function scene(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance' })
  if (!gl) return null
  const programs = {}
  for (const [name, [vertex, fragment]] of Object.entries(SHADERS)) {
    const program = gl.createProgram()
    for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment === 'GLOW' ? GLOW : fragment]]) {
      const s = gl.createShader(type)
      gl.shaderSource(s, COMMON + text)
      gl.compileShader(s)
      gl.attachShader(program, s)
      program[type] = s
    }
    gl.linkProgram(program)
    programs[name] = { program, at: {} }
  }
  // Asked for only now, so the browser can work on all of them at once.
  for (const [name, { program, at }] of Object.entries(programs)) {
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(`${name}: ${gl.getShaderInfoLog(program[gl.VERTEX_SHADER]) || gl.getShaderInfoLog(program[gl.FRAGMENT_SHADER]) || gl.getProgramInfoLog(program)}`)
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) { const { name: u } = gl.getActiveUniform(program, i); at[u] = gl.getUniformLocation(program, u) }
  }

  const buffer = data => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); if (data) gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b }
  // `parts` are [place, buffer, numbers, bytes to the next, bytes in, one for each of these].
  const layout = parts => {
    const v = gl.createVertexArray()
    gl.bindVertexArray(v)
    for (const [i, b, size, stride, from, every] of parts) {
      gl.bindBuffer(gl.ARRAY_BUFFER, b)
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, from)
      gl.vertexAttribDivisor(i, every)
    }
    gl.bindVertexArray(null)
    return v
  }
  const shape = vehicles(), body = buffer(shape), list = buffer(), one = buffer(), spans = buffer(), props = buffer(), posts = buffer()
  const each = b => [[1, b, 4, 32, 0, 1], [2, b, 4, 32, 16, 1]]
  const cube = []
  ;[[[.5, -.5], [.5, .5]], [[-.5, .5], [-.5, -.5]], [[.5, .5], [-.5, .5]], [[-.5, -.5], [.5, -.5]]].forEach(([a, b], face) => { for (const [p, z] of [[a, 0], [b, 0], [b, 1], [a, 0], [b, 1], [a, 1]]) cube.push(...p, z, face) })
  for (const p of [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, -.5], [.5, .5], [-.5, .5]]) cube.push(...p, 1, 4)
  const post = [0, 1].flatMap(piece => cube.map((v, i) => i % 4 === 3 ? piece : v))
  // The land is rings around whoever is looking, closer together near by.
  const land = [], AROUND = 96, OUT = 70, far = i => i ? 6 * 1.13 ** i : 0
  for (let i = 0; i < OUT; i++) for (let j = 0; j < AROUND; j++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
    const r = far(i + a), t = 2 * Math.PI * (j + b) / AROUND
    land.push(r * Math.cos(t), r * Math.sin(t))
  }
  const ways = {
    none: gl.createVertexArray(),
    land: layout([[0, buffer(new Float32Array(land)), 2, 0, 0, 0]]),
    road: layout([[0, spans, 3, 0, 0, 1]]),
    props: layout([[0, buffer(new Float32Array(cube)), 4, 0, 0, 0], ...each(props)]),
    posts: layout([[0, buffer(new Float32Array(post)), 4, 0, 0, 0], [1, posts, 2, 0, 0, 1]]),
    cars: layout([[0, body, 4, 32, 0, 0], [3, body, 4, 32, 16, 0], ...each(list)]),
    each: layout(each(list)),
    one: layout(each(one)),
  }
  gl.enable(gl.CULL_FACE)
  gl.enable(gl.DEPTH_TEST)
  gl.depthFunc(gl.LEQUAL)
  gl.blendFunc(gl.ONE, gl.ONE)

  const texture = gl.createTexture()
  let road, stretches, runs, things = 0, shown = null

  return {
    gl,
    // Lays the road out, and the town and trees around it.
    lay(next) {
      road = next
      const high = Math.ceil(road.n / WIDE), all = new Float32Array(WIDE * high * 4)
      all.set(road.points)
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, WIDE, high, 0, gl.RGBA, gl.FLOAT, all)
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST)
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
      // A stretch is 32 points of the list, all of one road. The ones between roads are out of the way.
      stretches = new Float32Array(road.n / STRETCH * 3).fill(1e9)
      runs = Array(road.n / STRETCH).fill(null)
      const paved = new Set(), key = (x, y) => Math.floor(x / 40) * 100003 + Math.floor(y / 40)
      for (const r of road.roads) for (let i = r.first; i < r.first + r.n; i++) {
        const x = road.points[i * 4], y = road.points[i * 4 + 1]
        for (let dx = -1; dx < 2; dx++) for (let dy = -1; dy < 2; dy++) paved.add(key(x + dx * 40, y + dy * 40))
        if (i % STRETCH) continue
        const long = Math.min(STRETCH, r.first + r.n - i), middle = i + (long >> 1)
        stretches.set(road.points.subarray(middle * 4, middle * 4 + 3), i / STRETCH * 3)
        runs[i / STRETCH] = { long, ramp: r.ramp ? 1 : 0, exit: r.lane - road.roads[0].lane - 16 }
      }
      let state = 4711
      const luck = () => (state = Math.imul(1664525, state) + 1013904223 >>> 0) / 4294967296
      const put = pillars(road), reach = road.reach, most = put.length + 9000 * 8
      for (let tries = 0; tries < 60000 && put.length < most; tries++) {
        const town = tries % 5 === 0, tree = !town && tries % 5 !== 1
        const r = town ? reach * .33 * Math.sqrt(luck()) : reach * 1.2 * Math.sqrt(luck()), a = luck() * 2 * Math.PI
        let x = r * Math.cos(a), y = r * Math.sin(a)
        if (town) { x = Math.round(x / 58) * 58 + 6 * luck(); y = Math.round(y / 58) * 58 + 6 * luck() }
        if (paved.has(key(x, y))) continue
        const middle = town ? Math.max(0, 1 - r / (reach * .33)) : 0
        if (tree) { const h = 7 + 9 * luck(); put.push(x, y, h * .5, h * .5, h + 3, luck(), 1, luck()) }
        else if (town) put.push(x, y, 20 + 20 * luck(), 20 + 20 * luck(), 10 + 26 * luck() + 330 * middle ** 1.6 * luck() ** 4, 0, 0, luck())
        else put.push(x, y, 9 + 10 * luck(), 8 + 8 * luck(), 9 + 7 * luck() ** 3, luck() * 3, 0, luck())
      }
      things = put.length / 8
      gl.bindBuffer(gl.ARRAY_BUFFER, props)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(put), gl.STATIC_DRAW)
      shown = null
    },
    // Which stretches of road are close enough for whole cars.
    close(eye, range) {
      const out = new Uint32Array(stretches.length / 3)
      for (let i = 0; i < out.length; i++) out[i] = Math.hypot(stretches[i * 3] - eye[0], stretches[i * 3 + 1] - eye[1], stretches[i * 3 + 2] - eye[2]) < range + 110 ? 1 : 0
      return out
    },
    // `view` is where we look from, the way, right and up, and the focal length in dots. `part` is how far between two steps it is.
    draw(frame, view, part, now, picked) {
      const { width, height } = canvas, { eye, ahead, side, up, focal } = view
      const near = Math.min(20, Math.max(.25, (eye[2] - ground(eye[0], eye[1])) * .08)), end = 60000
      const a = 2 * focal / width, b = 2 * focal / height, c = (end + near) / (end - near), d = -2 * end * near / (end - near)
      const seen = new Float32Array([0, 1, 2].flatMap(i => [side[i] * a, up[i] * b + ahead[i] * view.lift, ahead[i] * c, ahead[i]]).concat([0, 0, d, 0]))
      const use = name => {
        const { program, at } = programs[name]
        gl.useProgram(program)
        if (at.seen) gl.uniformMatrix4fv(at.seen, false, seen)
        if (at.eye) gl.uniform3fv(at.eye, eye)
        for (const [k, v] of [['pieces', road.n], ['segment', road.segment], ['focal', focal], ['haze', Math.max(5200, view.away * 3) * (1 - .55 * view.wet)], ['part', part], ['now', now], ['wet', view.wet], ['mirror', 0]]) if (at[k]) gl.uniform1f(at[k], v)
        return at
      }
      gl.viewport(0, 0, width, height)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
      gl.clear(gl.DEPTH_BUFFER_BIT)
      gl.bindTexture(gl.TEXTURE_2D, texture)

      if (frame !== shown) {
        gl.bindBuffer(gl.ARRAY_BUFFER, list)
        gl.bufferData(gl.ARRAY_BUFFER, frame.frame.subarray(0, frame.here * 8), gl.DYNAMIC_DRAW)
        shown = frame
      }

      // Only the road in front, in longer pieces further off.
      const pieces = [], lamps = []
      const slack = 130, cone = Math.hypot(width, height) / 2 / focal, open = Math.sqrt(1 + cone * cone)
      for (let i = 0; i < stretches.length / 3; i++) {
        const x = stretches[i * 3] - eye[0], y = stretches[i * 3 + 1] - eye[1], z = stretches[i * 3 + 2] - eye[2]
        const along = x * ahead[0] + y * ahead[1] + z * ahead[2], away = Math.hypot(x, y, z)
        if (away > slack && Math.sqrt(Math.max(0, away * away - along * along)) - cone * along > slack * open) continue
        const step = away < 700 ? 1 : away < 2200 ? 2 : away < 6000 ? 4 : 8
        const { long, ramp, exit } = runs[i], marked = ramp && exit === view.flooded ? 2 : ramp
        for (let k = 0; k < long; k += step) pieces.push(i * STRETCH + k, Math.min(step, long - k), marked)
        if (away < 900) for (let k = 0; k < long; k += LAMPS) if (!ramp || lampOn(road, i * STRETCH + k)) lamps.push((i * STRETCH + k) / LAMPS, ramp)
      }

      // What's solid, the nearest things first so what they hide costs nothing.
      use('cars')
      gl.bindVertexArray(ways.cars)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, shape.length / 8, frame.near)
      use('posts')
      gl.bindVertexArray(ways.posts)
      gl.bindBuffer(gl.ARRAY_BUFFER, posts)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lamps), gl.DYNAMIC_DRAW)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 60, lamps.length / 2)
      gl.disable(gl.CULL_FACE)
      use('road')
      gl.bindVertexArray(ways.road)
      gl.bindBuffer(gl.ARRAY_BUFFER, spans)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pieces), gl.DYNAMIC_DRAW)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 24, pieces.length / 3)
      gl.enable(gl.CULL_FACE)
      use('props')
      gl.bindVertexArray(ways.props)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, things)
      use('land')
      gl.bindVertexArray(ways.land)
      gl.drawArrays(gl.TRIANGLES, 0, land.length / 2)
      const at = use('sky')
      gl.uniform3fv(at.ahead, ahead)
      gl.uniform3fv(at.side, side)
      gl.uniform3fv(at.up, up)
      gl.uniform1f(at.lift, view.lift)
      gl.uniform2f(at.slope, width / 2 / focal, height / 2 / focal)
      gl.bindVertexArray(ways.none)
      gl.disable(gl.CULL_FACE)
      gl.drawArrays(gl.TRIANGLES, 0, 3)

      // Then everything that shines, on top of it.
      gl.depthMask(false)
      gl.enable(gl.BLEND)
      gl.enable(gl.POLYGON_OFFSET_FILL)
      gl.polygonOffset(-2, -4)
      use('beams')
      gl.bindVertexArray(ways.each)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 24, frame.near)
      if (picked) {
        gl.bindBuffer(gl.ARRAY_BUFFER, one)
        gl.bufferData(gl.ARRAY_BUFFER, picked, gl.DYNAMIC_DRAW)
        use('ring')
        gl.bindVertexArray(ways.one)
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1)
      }
      gl.disable(gl.POLYGON_OFFSET_FILL)
      const lit = use('lamps')
      gl.bindVertexArray(ways.none)
      for (const mirror of view.wet > 0 ? [1, 0] : [0]) {
        gl.uniform1f(lit.mirror, mirror)
        for (const r of road.roads) {
          // Beside a ramp it would mostly shine on grass.
          if (mirror && r.ramp) continue
          gl.uniform1f(lit.ramp, r.ramp ? 1 : 0)
          gl.drawArrays(gl.POINTS, r.first / LAMPS * 2, Math.ceil(r.n / LAMPS) * 2)
        }
      }
      const shining = use('lights')
      gl.bindVertexArray(ways.each)
      if (view.wet > 0) {
        gl.uniform1f(shining.mirror, 1)
        gl.drawArraysInstanced(gl.POINTS, 0, 4, frame.near)
        gl.uniform1f(shining.mirror, 0)
      }
      gl.drawArraysInstanced(gl.POINTS, 0, 6, frame.here)
      if (view.wet > 0) {
        use('rain')
        gl.bindVertexArray(ways.none)
        gl.drawArrays(gl.LINES, 0, 7000)
      }
      gl.enable(gl.CULL_FACE)
      gl.bindVertexArray(null)
      return { pieces: pieces.length / 3, cars: frame.near }
    },
    // Waits until everything asked for has been drawn, for timing it.
    settle() { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)) },
  }
}
