import*as T from"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js";
// Shared log textures: many brown bark shades, light cut-wood rings, moss greens.
const tx=c=>{const t=new T.CanvasTexture(c);t.magFilter=t.minFilter=T.NearestFilter;t.colorSpace=T.SRGBColorSpace;return t};
const barkC=document.createElement("canvas");barkC.width=barkC.height=16;{const x=barkC.getContext("2d"),pal=["#2e1a0c","#4a2c14","#5c3618","#7c4a24","#8f5a2b","#a86b35","#b98044","#3a2210"];for(let b=0;b<16;b++)for(let a=0;a<16;a++){const n=((a*3+b*11)^((b+2)*a*7))%19;x.fillStyle=pal[n%pal.length];x.fillRect(a,b,1,1)}for(let i=0;i<3;i++){x.fillStyle="#c8965a";x.fillRect(3,i*5+2,10,1)}}
const capC=document.createElement("canvas");capC.width=capC.height=16;{const x=capC.getContext("2d"),pal=["#b98d5c","#c9a06c","#d6b385","#e2c39a","#a67c4e","#8a6238"];for(let b=0;b<16;b++)for(let a=0;a<16;a++){const d=Math.hypot(a-7.5,b-7.5);x.fillStyle=pal[(Math.floor(d*1.3)+((a+b)%2?1:0))%pal.length];x.fillRect(a,b,1,1)}}
const mossC=document.createElement("canvas");mossC.width=mossC.height=8;{const x=mossC.getContext("2d"),pal=["#14532d","#166534","#3f6212","#4d7c0f","#65a30d"];for(let b=0;b<8;b++)for(let a=0;a<8;a++){x.fillStyle=pal[((a*5+b*3)^(a+b*7))%pal.length];x.fillRect(a,b,1,1)}}
const M=(c,r=.85)=>new T.MeshStandardMaterial({color:c,roughness:r,flatShading:1}),bk=new T.MeshStandardMaterial({map:tx(barkC),color:0xffffff,roughness:.82,flatShading:1}),be=new T.MeshStandardMaterial({map:tx(capC),color:0xffffff,roughness:.7,flatShading:1}),ms=new T.MeshStandardMaterial({map:tx(mossC),color:0xffffff,roughness:.9,flatShading:1}),tw=new T.MeshStandardMaterial({map:tx(barkC),color:0xb88a5a,roughness:.88,flatShading:1}),
mEye=new T.MeshBasicMaterial({color:0xffffff}),mDark=new T.MeshBasicMaterial({color:0x0b1220}),mTt=new T.MeshBasicMaterial({color:new T.Color(0xfff8e1).multiplyScalar(1.15)}),mTongue=new T.MeshStandardMaterial({color:0xff6b9c,roughness:.45,flatShading:1}),mCrease=new T.MeshBasicMaterial({color:0xd1306a});
// Shared geometry for every loggy. Spawning only makes meshes.
// The face sits in its own group so it stays upright while the log rolls.
const gC=new T.CylinderGeometry(.43,.43,1.3,6),gM=new T.BoxGeometry(.85,.12,.45),gT=new T.CylinderGeometry(.04,.06,.38,4),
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
