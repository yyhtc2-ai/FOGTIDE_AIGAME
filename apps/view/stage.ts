import {
  Scene,OrthographicCamera,WebGLRenderer,CanvasTexture,Mesh,MeshBasicMaterial,PlaneGeometry,
  DoubleSide,SRGBColorSpace,LinearFilter,LinearMipmapLinearFilter
} from 'three'
import {LIFT,VIEW_HEIGHT,SCALE_Z,TILT,at,clamp,type Position} from '../../packages/contracts'
import type {Paper,Ink} from './papers'

type Cut={p:Paper;x:number;z:number;width:number;height:number;order:number;alpha:number;foot:number;ground:boolean;mirror:boolean}
type Object3=Mesh<PlaneGeometry,MeshBasicMaterial>
/** Z is south, +Y is elevation. Projection functions are also used by the CSS overlay/vectors
 * and the non-WebGL fallback. UI font scale does not change the camera rectangle. */
export class Stage{
  root:HTMLCanvasElement
  renderer?:WebGLRenderer
  camera=new OrthographicCamera(-8,8,8,-8,.05,200)
  scene=new Scene()
  flat?:Ink
  shared=new PlaneGeometry(1,1)
  pool:Object3[]=[]
  textures=new Map<Paper,{tex:CanvasTexture,last:number}>()
  cuts:Cut[]=[]
  zoom=1
  w=0
  h=0
  ratio=1
  x=0
  z=0
  counter=0
  resolution=1
  get pp(){return this.h/VIEW_HEIGHT}
  get width(){return this.ratio*VIEW_HEIGHT}
  get gl(){return !!this.renderer}
  constructor(node:HTMLElement,compat=false){
    const el=this.root=document.createElement('canvas')
    el.id='sea'
    node.appendChild(el)
    const gl=!compat&&el.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance',depth:false,stencil:false})
    if(gl){
      const r=this.renderer=new WebGLRenderer({canvas:el,context:gl,alpha:false,antialias:false})
      r.setClearColor(0x1b4b58)
      r.sortObjects=false
      this.camera.position.set(0,Math.sin(TILT)*88,Math.cos(TILT)*88)
      this.camera.lookAt(0,0,0)
    }else{
      this.flat=el.getContext('2d',{alpha:false})!
      if(!this.flat)throw Error('请启用浏览器画布')
    }
  }
  size(w:number,h:number,scale=1){
    this.w=w;this.h=h
    this.ratio=clamp(w/h,.65,2.45)
    this.resolution=scale
    if(this.renderer){
      const c=this.camera
      c.top=VIEW_HEIGHT/2;c.bottom=-c.top
      c.right=this.width/2;c.left=-c.right
      c.updateProjectionMatrix()
      this.renderer.setPixelRatio(scale)
      this.renderer.setSize(w,h,false)
    }else{
      this.root.width=w*scale;this.root.height=h*scale
      if(this.flat)this.flat.setTransform(scale,0,0,scale,0,0)
    }
  }
  reset(){
    for(const entry of this.textures.values())entry.tex.dispose()
    this.textures.clear()
    this.cuts.length=0
    for(const m of this.pool){m.visible=false;m.material.map=null}
    this.flat?.clearRect(0,0,this.w,this.h)
  }
  dispose(){
    this.reset()
    this.pool.forEach(m=>m.material.dispose())
    this.scene.clear();this.shared.dispose();this.renderer?.dispose()
    this.root.remove()
  }
  start(p:Position){
    this.x=p.x;this.z=p.z-LIFT/SCALE_Z
    this.cuts.length=0;this.counter++
  }
  X(x:number){return (x-this.x)*this.pp+this.w*.5}
  Y(z:number){return (z-this.z)*this.pp*SCALE_Z+this.h*.5}
  world(x:number,y:number){return at(this.x+(x-this.w/2)/this.pp,this.z+(y-this.h/2)/this.pp/SCALE_Z)}
  within(x:number,z:number,extra=2){
    return Math.abs(x-this.x)<this.width/2+extra&&Math.abs(z-this.z)*SCALE_Z<VIEW_HEIGHT/2+extra
  }
  cut(p:Paper,x:number,z:number,width:number,order=z,alpha=1,foot=.93,mirror=false,height=width*p.height/p.width){
    if(alpha>0)this.cuts.push({p,x,z,width,height,order,alpha,foot,mirror,ground:false})
  }
  floor(p:Paper,x:number,z:number,width:number,order=-10000,height=width,alpha=1){
    this.cuts.push({p,x,z,width,height,order,alpha,foot:.5,mirror:false,ground:true})
  }
  private texture(p:Paper){
    let entry=this.textures.get(p)
    if(!entry){
      const tex=new CanvasTexture(p)
      tex.colorSpace=SRGBColorSpace
      tex.magFilter=LinearFilter;tex.minFilter=LinearMipmapLinearFilter
      this.textures.set(p,entry={tex,last:this.counter})
    }
    entry.last=this.counter
    return entry.tex
  }
  // The new season must not upload a full viewport of mipmaps on the first frame.
  prime(p:Paper){
    this.renderer?.initTexture(this.texture(p))
  }
  retain(tiles:Iterable<Paper>){
    for(const p of tiles){
      const entry=this.textures.get(p)
      if(entry)entry.last=this.counter
    }
  }
  render(){
    const f=this.cuts
    f.sort((a,b)=>a.order-b.order)
    if(this.flat){
      const g=this.flat
      for(const a of f){
        const w=this.pp*a.width,h=this.pp*a.height*(a.ground?SCALE_Z:1)
        const x=this.X(a.x),y=this.Y(a.z)-a.foot*h
        g.globalAlpha=a.alpha
        if(a.mirror){g.save();g.translate(x,y);g.scale(-1,1);g.drawImage(a.p,-w*.5,0,w,h);g.restore()}
        else if(a.ground){
          // Adjacent patches must share one physical pixel edge at fractional DPI.
          const align=(n:number)=>Math.round(n*this.resolution)/this.resolution
          const left=align(x-w*.5),top=align(y)
          g.drawImage(a.p,left,top,align(x+w*.5)-left,align(y+h)-top)
        }else g.drawImage(a.p,x-w*.5,y,w,h)
      }
      g.globalAlpha=1
      return
    }
    const c=this.camera
    c.position.x=this.x;c.position.z=this.z+Math.cos(TILT)*88
    // The draw list is already stable-sorted. One transparent pass for ground, shadows and cutouts.
    for(let i=0;i<f.length;i++){
      const a=f[i]
      let m=this.pool[i]
      if(!m){
        const mat=new MeshBasicMaterial({transparent:true,depthTest:false,depthWrite:false,toneMapped:false,side:DoubleSide})
        mat.forceSinglePass=true
        m=new Mesh(this.shared,mat);m.frustumCulled=false
        this.pool.push(m);this.scene.add(m)
      }
      m.visible=true
      m.scale.set(a.mirror?-a.width:a.width,a.height,1)
      if(a.ground){
        m.rotation.set(-Math.PI/2,0,0);m.position.set(a.x,0,a.z)
      }else{
        m.quaternion.copy(c.quaternion)
        const rise=(a.foot-.5)*a.height
        m.position.set(a.x,rise*Math.cos(TILT),a.z-rise*SCALE_Z)
      }
      m.material.map=this.texture(a.p);m.material.opacity=a.alpha
    }
    for(let i=f.length;i<this.pool.length;i++)this.pool[i].visible=false
    this.renderer!.render(this.scene,c)
    if(this.counter%90===1){
      for(const [p,r] of this.textures){
        const wait=p.width>=440?120:360
        if(r.last<this.counter-wait){r.tex.dispose();this.textures.delete(p)}
      }
    }
  }
}
