import*as T from"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js";
// Shared log textures: warm brown bark with grain and knots, cut rings on the ends, moss greens.
const tx=c=>{const t=new T.CanvasTexture(c);t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.colorSpace=T.SRGBColorSpace;return t};
const barkC=document.createElement("canvas");barkC.width=barkC.height=32;{const x=barkC.getContext("2d"),pal=["#4a2c14","#5c3618","#6b4223","#7c4d2a","#8b5a31","#9a6638","#a97444","#5a361d"];let sd=12345;const rnd=()=>{sd=(sd*1103515245+12345)&0x7fffffff;return sd/0x7fffffff};for(let a=0;a<32;a++){let base=pal[2+((a*7+3)%5)];for(let b=0;b<32;b++){const n=rnd();let c=base;if(n>.86)c=pal[Math.floor(rnd()*3)];else if(n<.12)c="#3d2412";else if(n>.76)c="#c8965a";x.fillStyle=c;x.fillRect(a,b,1,1)}}for(let b=0;b<32;b++){x.fillStyle=pal[b%6];x.fillRect(6+(b%2),b,1,1);x.fillStyle=pal[6];if(b%5<2)x.fillRect(23,b,1,1)}const kx=[9,24],ky=[11,24];for(let i=0;i<2;i++){const g=x.createRadialGradient(kx[i],ky[i],0,kx[i],ky[i],5);g.addColorStop(0,"#2e1a0c");g.addColorStop(.55,"#5c3618");g.addColorStop(1,"rgba(92,54,24,0)");x.fillStyle=g;x.beginPath();x.arc(kx[i],ky[i],5,0,7);x.fill()}}
const capC=document.createElement("canvas");capC.width=capC.height=32;{const x=capC.getContext("2d"),pal=["#e6c9a0","#d6b385","#c9a06c","#b98d5c","#a67c4e","#8a6238"];for(let b=0;b<32;b++)for(let a=0;a<32;a++){const d=Math.hypot(a-15.5,b-15.5)+((a*3+b*7)%3)*.25;x.fillStyle=pal[Math.floor(d*1.15)%pal.length];x.fillRect(a,b,1,1)}x.strokeStyle="#7c4a24";x.lineWidth=.6;x.beginPath();for(let r=4;r<16;r+=4){x.moveTo(16+Math.cos(0)*r,16+Math.sin(0)*r);x.arc(16,16,r*1.0,0,6.283)}x.stroke()}
const mossC=document.createElement("canvas");mossC.width=mossC.height=16;{const x=mossC.getContext("2d"),pal=["#14532d","#166534","#15803d","#3f6212","#4d7c0f","#65a30d","#22c55e"];for(let b=0;b<16;b++)for(let a=0;a<16;a++){const n=((a*5+b*3)^(a+b*7))%13;x.fillStyle=pal[n%pal.length];x.fillRect(a,b,1,1)}}
const bk=new T.MeshStandardMaterial({map:tx(barkC),color:0xffffff,roughness:.78,flatShading:1}),be=new T.MeshStandardMaterial({map:tx(capC),color:0xffffff,roughness:.65,flatShading:1}),ms=new T.MeshStandardMaterial({map:tx(mossC),color:0xffffff,roughness:.9,flatShading:1}),tw=new T.MeshStandardMaterial({map:tx(barkC),color:0xc49a6c,roughness:.85,flatShading:1}),
mEye=new T.MeshBasicMaterial({color:0xffffff}),mDark=new T.MeshBasicMaterial({color:0x0b1220}),mTt=new T.MeshBasicMaterial({color:new T.Color(0xfff8e1).multiplyScalar(1.15)}),mTongue=new T.MeshStandardMaterial({color:0xff6b9c,roughness:.45,flatShading:1}),mCrease=new T.MeshBasicMaterial({color:0xd1306a});
// Shared geometry for every loggy. Spawning only makes meshes.
// The face sits in its own group so it stays upright while the log rolls.
const gC=new T.CylinderGeometry(.43,.43,1.3,8),gM=new T.BoxGeometry(.85,.12,.45),gT=new T.CylinderGeometry(.04,.06,.38,4),
gEyeW=new T.IcosahedronGeometry(.15,1),gPup=new T.BoxGeometry(.09,.1,.05),gMouth=new T.BoxGeometry(.3,.08,.05),gTooth=new T.BoxGeometry(.075,.07,.04),
gTongue=new T.CapsuleGeometry(.075,.26,2,5).rotateX(Math.PI/2),gCrease=new T.BoxGeometry(.022,.02,.26);
export function createLoggy(){
  const b=new T.Group();
  const c=new T.Mesh(gC,[bk,be,be]);c.rotation.z=Math.PI/2;c.castShadow=1;
  const m=new T.Mesh(gM,ms);m.position.set(0,.4,.05);
  b.add(c,m);
  [-1,1].forEach(s=>{const t=new T.Mesh(gT,tw);t.position.set(s*.72,.08,0);t.rotation.z=-s*1.2;t.castShadow=1;b.add(t)});
  const face=new T.Group(),B=(g,mt,no)=>{const o=new T.Mesh(g,mt);if(no)o.userData.no=1;return o};
  const eye=(x,y,z,s,px,py)=>{const e=B(gEyeW,mEye,1);e.position.set(x,y,z);e.scale.setScalar(s);const p=B(gPup,mDark,1);p.position.set(px,py,.13);e.add(p);face.add(e);return e};
  eye(-.15,.15,.31,.95,.04,.05);eye(.17,.11,.33,.75,-.045,.03);
  const mo=B(gMouth,mDark,1);mo.position.set(0,-.07,.395);face.add(mo);
  const tt=B(gTooth,mTt,1);tt.position.set(-.055,.0,.4);face.add(tt);
  const tongue=new T.Group();tongue.position.set(0,-.08,.395);
  const tg=B(gTongue,mTongue,1);tg.position.set(0,0,.15);tg.scale.set(1.1,.6,1);
  const dc=B(gCrease,mCrease,1);dc.position.set(0,.04,.05);tg.add(dc);
  tongue.add(tg);tongue.rotation.x=1.15;face.add(tongue);
  b.add(face);
  b.userData.face=face;b.userData.tng=tongue;
  return b
}
