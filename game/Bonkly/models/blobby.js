import*as T from"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js";
// One shared slime texture, materials and geometry set for every blobby. Spawning only makes meshes.
// Slime texture: many green shades, from deep goo to bright lime shine.
// Slime texture: many green shades, gooey blobs and bright lime bubbles.
const tc=document.createElement("canvas");tc.width=tc.height=32;{const x=tc.getContext("2d"),pal=["#0b6b34","#0e7a3c","#128a42","#16a34a","#1fb855","#22c55e","#34d06e","#4ade80","#6ee7a0","#0e7490","#0a5c3a"];for(let b=0;b<32;b++)for(let a=0;a<32;a++){const n=((a*5+b*9)^((a+3)*b*7))%29;x.fillStyle=pal[n%pal.length];x.fillRect(a,b,1,1)}for(let i=0;i<10;i++){const cx=(i*13+5)%32,cy=(i*19+7)%32,r=1.5+(i%3);const g=x.createRadialGradient(cx-1,cy-1,0,cx,cy,r);g.addColorStop(0,"#d9f99d");g.addColorStop(.5,"#86efac");g.addColorStop(1,"rgba(134,239,172,0)");x.fillStyle=g;x.beginPath();x.arc(cx,cy,r,0,6.283);x.fill()}for(let i=0;i<5;i++){const cx=(i*23+9)%32,cy=(i*11+3)%32,r=2+(i%2);const g=x.createRadialGradient(cx,cy,0,cx,cy,r);g.addColorStop(0,"#064e2a");g.addColorStop(1,"rgba(6,78,42,0)");x.fillStyle=g;x.beginPath();x.arc(cx,cy,r,0,6.283);x.fill()}}
const tex=new T.CanvasTexture(tc);tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.generateMipmaps=true;tex.colorSpace=T.SRGBColorSpace;
// Translucent slime look: low roughness, soft inner green glow, mostly clear.
const mat=new T.MeshStandardMaterial({color:0x4ade80,map:tex,roughness:.18,metalness:.05,emissive:0x0a5c2e,emissiveIntensity:.4,transparent:1,opacity:.9,flatShading:1});mat.userData.olT=1;
const mEye=new T.MeshBasicMaterial({color:0xffffff}),mDark=new T.MeshBasicMaterial({color:0x0b1220}),mTeeth=new T.MeshBasicMaterial({color:new T.Color(0xfff8e1).multiplyScalar(1.15)}),mTongue=new T.MeshStandardMaterial({color:0xff6b9c,roughness:.45,flatShading:1}),mCrease=new T.MeshBasicMaterial({color:0xd1306a});
// Shared geometry. Big googly eye, tiny eye, pupils, buck teeth, tongue.
const gTorso=new T.IcosahedronGeometry(.56,1),gDome=new T.IcosahedronGeometry(.42,1),gEyeW=new T.IcosahedronGeometry(.15,1),gPup=new T.BoxGeometry(.09,.1,.05),gTeeth=new T.BoxGeometry(.12,.055,.04),gMouth=new T.BoxGeometry(.24,.07,.04),gTongue=new T.CapsuleGeometry(.07,.2,2,5).rotateX(Math.PI/2),gCrease=new T.BoxGeometry(.022,.02,.22),gSeg1=new T.BoxGeometry(.16,.34,.16),gSeg2=new T.BoxGeometry(.12,.26,.12);
export function createBlobby(){
  const mesh=new T.Group(),B=(g,m,no)=>{const o=new T.Mesh(g,m);if(no)o.userData.no=1;else o.castShadow=1;return o};
  const torso=B(gTorso,mat);torso.scale.set(1.08,.82,1.02);torso.position.y=.12;
  const head=new T.Group();head.position.y=.48;
  const dome=B(gDome,mat);dome.scale.set(1,.88,.96);head.add(dome);
  // Bug eyes: one big, one small. Pupils look in different ways.
  const eye=(x,y,z,s,px,py)=>{const e=B(gEyeW,mEye,1);e.position.set(x,y,z);e.scale.setScalar(s);const p=B(gPup,mDark,1);p.position.set(px,py,.13);e.add(p);head.add(e);return e};
  eye(-.16,.10,.30,.95,.04,.045);eye(.17,.05,.32,.76,-.04,-.045);
  // Goofy open mouth, buck teeth, tongue hanging out and down.
  const mo=B(gMouth,mDark,1);mo.position.set(0,-.175,.35);head.add(mo);
  const tt=B(gTeeth,mTeeth,1);tt.position.set(0,-.15,.375);head.add(tt);
  const tongue=new T.Group();tongue.position.set(0,-.185,.36);
  const tg=B(gTongue,mTongue,1);tg.position.set(0,0,.14);tg.scale.set(1.1,.6,1);
  const dc=B(gCrease,mCrease,1);dc.position.set(0,.04,.04);tg.add(dc);
  tongue.add(tg);tongue.rotation.x=.55;head.add(tongue);
  mesh.add(torso,head);
  const tent=[[-.38,-.1,.18],[.38,-.1,.18],[-.32,-.1,-.24],[.32,-.1,-.24]].map(([x,y,z])=>{const piv=new T.Group();piv.position.set(x,y,z);const seg1=new T.Mesh(gSeg1,mat),seg2=new T.Mesh(gSeg2,mat);seg1.position.y=-.16;seg2.position.y=-.42;seg1.castShadow=seg2.castShadow=1;piv.add(seg1,seg2);mesh.add(piv);return{piv,seg1,seg2}});
  return{mesh,torso,head,tent,tongue,hv:{x:0,y:0,z:0}}
}
