import*as T from"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js";
const M=(c,r=.85)=>new T.MeshStandardMaterial({color:c,roughness:r,flatShading:1}),bk=M(0x7c4a24,.9),be=M(0xd6b385,.8),ms=M(0x3f6212,.9),tw=M(0x4a2e16,.9),
mEye=new T.MeshBasicMaterial({color:0xffffff}),mDark=new T.MeshBasicMaterial({color:0x0b1220}),mTt=new T.MeshBasicMaterial({color:new T.Color(0xfff8e1).multiplyScalar(1.15)}),mTongue=new T.MeshStandardMaterial({color:0xff6b9c,roughness:.55,flatShading:1}),mCrease=new T.MeshBasicMaterial({color:0xd1306a});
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
