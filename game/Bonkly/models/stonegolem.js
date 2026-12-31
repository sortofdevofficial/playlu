import*as T from"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js";
// Shared stone textures: slate shades, dark core, moss greens.
const tx=c=>{const t=new T.CanvasTexture(c);t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.colorSpace=T.SRGBColorSpace;return t};
const stC=document.createElement("canvas");stC.width=stC.height=32;{const x=stC.getContext("2d"),pal=["#27313f","#2e3a4a","#334155","#3b4759","#3f4c5c","#475569","#556275","#64748b","#748196","#2b3644"];let sd=777;const rnd=()=>{sd=(sd*1103515245+12345)&0x7fffffff;return sd/0x7fffffff};for(let b=0;b<32;b+=4)for(let a=0;a<32;a+=4){const base=pal[1+Math.floor(rnd()*7)];for(let j=0;j<4;j++)for(let i=0;i<4;i++){const n=rnd();let c=base;if(n>.84)c="#8b97a8";else if(n<.14)c="#1c2533";x.fillStyle=c;x.fillRect(a+i,b+j,1,1)}}x.strokeStyle="#1a2330";x.lineWidth=.7;x.beginPath();x.moveTo(3,2);x.lineTo(9,7);x.lineTo(8,13);x.moveTo(20,18);x.lineTo(26,22);x.lineTo(29,18);x.moveTo(14,26);x.lineTo(19,29);x.stroke()}
const dkC=document.createElement("canvas");dkC.width=dkC.height=16;{const x=dkC.getContext("2d"),pal=["#0f172a","#131c2e","#172033","#1e293b","#273449","#22304a"];for(let b=0;b<16;b++)for(let a=0;a<16;a++){const n=((a*3+b*5)^(a+b*3))%11;x.fillStyle=pal[n%pal.length];x.fillRect(a,b,1,1)}}
const msC=document.createElement("canvas");msC.width=msC.height=16;{const x=msC.getContext("2d"),pal=["#1a2e05","#23400b","#2d4a0e","#365314","#3f6212","#4d7c0f","#65a30d","#84cc16"];for(let b=0;b<16;b++)for(let a=0;a<16;a++){const n=((a*5+b*3)^(a+b*7))%13;x.fillStyle=pal[n%pal.length];x.fillRect(a,b,1,1)}}
const M=(m,r=.9,mo=.15)=>new T.MeshStandardMaterial({map:tx(m),color:0xffffff,roughness:r,metalness:mo,flatShading:1}),B=(w,h,d,m,x=0,y=0,z=0,rx=0,rz=0)=>{const o=new T.Mesh(new T.BoxGeometry(w,h,d),m);o.position.set(x,y,z);o.rotation.set(rx,0,rz);o.castShadow=o.receiveShadow=1;return o},D=(r,m,x,y,z,sx=1,sy=1,sz=1)=>{const o=new T.Mesh(new T.DodecahedronGeometry(r,0),m);o.scale.set(sx,sy,sz);o.position.set(x,y,z);o.castShadow=o.receiveShadow=1;return o};
const st=M(stC,.9,.12),dk=M(dkC,.95,.1),ms=M(msC,.9,.05),cr=new T.MeshStandardMaterial({color:0xff3b00,emissive:0xdc2626,emissiveIntensity:2.6,roughness:.2,flatShading:1}),mEye=new T.MeshBasicMaterial({color:0xffffff}),mDark=new T.MeshBasicMaterial({color:0x0b1220}),mTongue=new T.MeshStandardMaterial({color:0xff6b9c,roughness:.45,flatShading:1}),mCrease=new T.MeshBasicMaterial({color:0xd1306a});
const gEyeW=new T.IcosahedronGeometry(.17,1),gPup=new T.BoxGeometry(.1,.11,.06),gTongue=new T.CapsuleGeometry(.09,.32,2,5).rotateX(Math.PI/2),gCrease=new T.BoxGeometry(.026,.024,.3);
export function createGolem(){
  const g=new T.Group(),body=new T.Group(),head=new T.Group();
  body.add(D(1.55,st,0,2.55,0,1.2,1.35,1.1),B(1.6,.5,1.4,dk,0,1.55,0),D(.65,cr,0,2.5,.95,.7,.9,.35),B(1.3,.16,.18,cr,0,2.85,1.05,.1,.25),B(1.1,.14,.18,cr,0,2.15,1.02,-.1,-.2),B(.55,.9,.55,ms,-1,3.55,-.25,.2,.35),B(.55,.9,.55,ms,1,3.55,-.25,.2,-.35),B(.32,.95,.32,dk,-.55,4.15,-.35,-.3,.25),B(.32,.95,.32,dk,.55,4.15,-.35,-.3,-.25));
  head.position.set(0,3.85,.6);head.add(B(1.25,.55,1.2,st,0,.25),B(1.35,.22,.4,dk,0,.1,.52,.15),B(.95,.55,.9,dk,0,-.28,.2,-.2),B(.78,.16,.2,cr,0,-.1,.6),B(.26,.12,.14,cr,-.34,.08,.62,0,.18),B(.26,.12,.14,cr,.34,.08,.62,0,-.18));
  [-.32,0,.32].forEach(x=>head.add(B(.14,.28,.12,st,x,-.02,.58)));
  const eye=(x,y,z,s,px,py)=>{const e=new T.Mesh(gEyeW,mEye);e.userData.no=1;e.position.set(x,y,z);e.scale.setScalar(s);const p=new T.Mesh(gPup,mDark);p.userData.no=1;p.position.set(px,py,.13);e.add(p);head.add(e);return e};
  eye(-.34,.26,.58,1,.05,.05);eye(.36,.24,.56,.78,-.05,-.04);
  const tongue=new T.Group();tongue.position.set(0,-.34,.6);
  const tgm=new T.Mesh(gTongue,mTongue);tgm.userData.no=1;tgm.position.set(0,0,.16);tgm.scale.set(1.2,.6,1);
  const dcm=new T.Mesh(gCrease,mCrease);dcm.userData.no=1;dcm.position.set(0,.045,.05);tgm.add(dcm);
  tongue.add(tgm);tongue.rotation.x=1.25;head.add(tongue);
  body.add(head);g.add(body);
  const arm=s=>{const p=new T.Group();p.position.set(s*1.55,3.2,.1);p.add(D(.85,st,0,.25,0,1.1,.9,1.1),D(.42,cr,s*.35,.35,.45,.6,.6,.5),B(1.05,1.95,1.15,st,s*.15,-.9,.1,-.14),B(1.25,.9,1.25,dk,s*.2,-2.1,.25),B(.28,.65,.28,st,s*.45,-2.55,.55),B(.28,.65,.28,st,s*-.05,-2.55,.55));return p};
  const leg=(s,z)=>{const p=new T.Group();p.position.set(s*.72,1.35,z);p.add(B(.95,.85,1.05,dk,0,-.32),B(1.08,.52,1.4,st,0,-1.08,.18),B(.9,.1,.14,cr,0,-.72,.52));return p};
  const armL=arm(-1),armR=arm(1),legL=leg(-1,.1),legR=leg(1,-.1);body.add(armL,armR,legL,legR);
  return{g,body,head,armL,armR,legL,legR,cr,tongue,update:(t,mv=1)=>{const w=mv?Math.sin(t*6.2):0,c=mv?Math.cos(t*6.2):0,br=Math.sin(t*3)*.05;body.position.y=mv?Math.abs(c)*.2:br;body.rotation.z=w*.08;head.rotation.x=-w*.12+br;armL.rotation.x=w*.78;armR.rotation.x=-w*.78;legL.rotation.x=-w*.62;legR.rotation.x=w*.62;cr.emissiveIntensity=2.4+Math.sin(t*7)*.9;tongue.rotation.x=1.25+Math.sin(t*7.5)*.2;tongue.rotation.z=Math.sin(t*5.1)*.16}}
}
