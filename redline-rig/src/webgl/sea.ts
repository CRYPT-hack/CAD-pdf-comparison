import * as T from "three";
export function environment(scene: T.Scene, mix: { value: number }) {
  const time = { value: 0 };
  const sky = new T.Mesh(
    new T.SphereGeometry(500, 32, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { uCadMix: mix },
      vertexShader:
        "varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);}",
      fragmentShader: `varying vec3 v;uniform float uCadMix;
 void main(){vec3 d=normalize(v);float h=smoothstep(.0,.68,d.y);
 vec3 sky=mix(vec3(.78,.84,.89),vec3(.48,.64,.79),h)+.14*pow(max(dot(d,normalize(vec3(-.5,.35,-.7))),0.),12.);
 gl_FragColor=vec4(mix(sky,vec3(.953,.949,.929),uCadMix),1.);}`,
    }),
  );
  const water = new T.Mesh(
    new T.PlaneGeometry(720, 720, 200, 200).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({
      uniforms: { uCadMix: mix, t: time },
      vertexShader: `uniform float t,uCadMix;varying vec3 p;
 void main(){p=position;p.y=(1.-uCadMix)*(.25*sin(p.z*.38+t*.8+p.x*.14)+.12*cos(p.x*.52-t));gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
      fragmentShader: `varying vec3 p;uniform float t,uCadMix;
 float wave(vec2 a){
 vec2 b=mat2(.8,-.6,.6,.8)*a;
 a.y+=.38*sin(a.x*.71+t*.4)+.22*cos(a.x*.97+a.y*.38);
 return .32*sin(a.y*.78+t+.6*cos(a.x*.51))+.13*sin(b.x*1.3+b.y*1.8-t)+.052*sin(a.y*4.+cos(a.x*2.-t)+t)+.012*cos(b.y*7.+sin(a.x*4.+t));
 }
 void main(){
 vec3 view=normalize(cameraPosition-p);
 vec2 q=p.xz;
 float w=wave(q);
 vec3 n=normalize(vec3(w-wave(q+vec2(.06,0)),.13,w-wave(q+vec2(0,.06))));
 float f=pow(1.-max(0.,dot(view,n)),3.);
 vec3 ocean=mix(vec3(.1,.28,.34),vec3(.55,.69,.78),f)+.09*w;
 ocean+=.37*pow(max(0.,dot(reflect(-view,n),normalize(vec3(-.5,.35,-.7)))),48.);
 ocean*=.7+.3*smoothstep(12.,30.,length(q*vec2(.8,1.15)));
 float dist=distance(cameraPosition,p)/max(1.,length(cameraPosition.xz)/113.);ocean=mix(ocean,vec3(.78,.84,.89),smoothstep(70.,218.,dist));
 vec2 grid=abs(fract(q*.5-.5)-.5)/max(fwidth(q*.5),vec2(.001));
 vec3 cad=vec3(.953,.949,.929)-.095*(1.-min(1.,min(grid.x,grid.y)))*(1.-smoothstep(50.,170.,dist));
 gl_FragColor=vec4(mix(ocean,cad,uCadMix),1.);}`,
    }),
  );
  sky.renderOrder = -2;
  scene.add(sky, water);
  return time;
}
