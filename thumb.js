
// ══════════════════════════════════
// STATE
// ══════════════════════════════════
const S = {
  bgImage:null, bgType:'image', bgGradient:null,
  layers:[], nextId:0, activeLayerId:null,
  adjustments:{brightness:100,contrast:100,saturate:100,hue:0,blur:0,sharpen:0,vignette:0,noise:0,temp:0},
  fxSet:new Set(), fusionFxSet:new Set(),
  fusionParams:{glitch:{intensity:5},chromatic:{shift:3},bloom:{intensity:30},grain:{amount:15},scanlines:{opacity:30},duotone:{color1:'#ff006e',color2:'#3a86ff'},halftone:{size:4},haze:{amount:40}},
  textStyles:new Set(), colorMode:'solid',
  history:[], historyIdx:-1,
  dragging:null, dragOffX:0, dragOffY:0,
  polyActive:false, polyPoints:[], polyMode:'cut',
  aiStyle:'cinematic', aiResultImage:null,
  layerDragSrc:null,
  editingLayerId:null,
  // brush
  brushActive:false, brushMode:'paint', brushSize:30, brushPainting:false,
  brushMaskData:null, brushPreviewData:null,
  // AI modal
  selectedModel:'nano_banana', modalAiStyle:'cinematic',
  apiKeys:{gpt4o:'',dalle3:'',stability:''},
  modalGenerating:false, modalCancelToken:false,
};

const canvas = document.getElementById('mainCanvas');
const ctx = canvas.getContext('2d');
const hCanvas = document.getElementById('histCanvas');
const hCtx = hCanvas.getContext('2d');
const polyCanvas = document.getElementById('polyCanvas');
const polyCtx = polyCanvas.getContext('2d');
const brushCanvas = document.getElementById('brushCanvas');
const brushCtx = brushCanvas.getContext('2d');
const brushCursor = document.getElementById('brushCursor');

// ══════════════════════════════════
// HISTORY
// ══════════════════════════════════
function saveHistory(){
  const snap={adjustments:{...S.adjustments},fxSet:new Set(S.fxSet),fusionFxSet:new Set(S.fusionFxSet),
    fusionParams:JSON.parse(JSON.stringify(S.fusionParams)),
    layers:S.layers.map(l=>({...l,styles:l.styles?new Set(l.styles):undefined})),
    bgType:S.bgType,bgGradient:S.bgGradient};
  S.history=S.history.slice(0,S.historyIdx+1);
  S.history.push(snap);
  if(S.history.length>60)S.history.shift();
  S.historyIdx=S.history.length-1;
  updateHistoryUI();
}
function undo(){if(S.historyIdx<=0)return;S.historyIdx--;restoreSnap(S.history[S.historyIdx]);updateHistoryUI();}
function redo(){if(S.historyIdx>=S.history.length-1)return;S.historyIdx++;restoreSnap(S.history[S.historyIdx]);updateHistoryUI();}
function restoreSnap(snap){
  S.adjustments={...snap.adjustments};S.fxSet=new Set(snap.fxSet);S.fusionFxSet=new Set(snap.fusionFxSet||[]);
  S.fusionParams=JSON.parse(JSON.stringify(snap.fusionParams||S.fusionParams));
  S.layers=snap.layers.map(l=>({...l,styles:l.styles?new Set(l.styles):undefined}));
  S.bgType=snap.bgType||'image';S.bgGradient=snap.bgGradient||null;
  syncAdjUI();syncFxUI();redraw();renderLayers();
}
function updateHistoryUI(){
  document.getElementById('undoBtn').disabled=S.historyIdx<=0;
  document.getElementById('redoBtn').disabled=S.historyIdx>=S.history.length-1;
  document.getElementById('historyInfo').textContent=`History: ${S.historyIdx+1}/${S.history.length}`;
}
function syncAdjUI(){
  const map={brightness:'brV',contrast:'coV',saturate:'saV',hue:'huV',blur:'blV',sharpen:'shV',vignette:'viV',noise:'noV',temp:'teV'};
  const ids={brightness:'brightnessR',contrast:'contrastR',saturate:'saturateR',hue:'hueR',blur:'blurR',sharpen:'sharpenR',vignette:'vignetteR',noise:'noiseR',temp:'tempR'};
  for(const k in map){document.getElementById(ids[k]).value=S.adjustments[k];document.getElementById(map[k]).textContent=S.adjustments[k];}
}
function syncFxUI(){
  document.querySelectorAll('.fx-btn').forEach(b=>b.classList.remove('active'));
  S.fxSet.forEach(f=>{const el=document.getElementById('fx-'+f);if(el)el.classList.add('active');});
  document.querySelectorAll('.fusion-fx-btn').forEach(b=>b.classList.remove('active'));
  S.fusionFxSet.forEach(f=>{const el=document.getElementById('fusion-'+f);if(el)el.classList.add('active');});
}

// ══════════════════════════════════
// BACKGROUND THEMES
// ══════════════════════════════════
const GRADIENT_PRESETS = [
  {name:'Midnight',colors:['#0a0c10','#1a1a2e','#16213e'],dir:'to bottom'},
  {name:'Sunset',colors:['#ff6b6b','#feca57','#ff9ff3'],dir:'135deg'},
  {name:'Ocean',colors:['#0077b6','#00b4d8','#90e0ef'],dir:'to bottom'},
  {name:'Forest',colors:['#1b4332','#2d6a4f','#52b788'],dir:'135deg'},
  {name:'Neon',colors:['#2d00f7','#6a00f4','#f20089'],dir:'135deg'},
  {name:'Gold',colors:['#7f4a00','#d4a017','#f5d67a'],dir:'135deg'},
  {name:'Arctic',colors:['#caf0f8','#90e0ef','#0077b6'],dir:'to bottom'},
  {name:'Cosmos',colors:['#03045e','#480ca8','#f72585'],dir:'135deg'},
  {name:'Sakura',colors:['#ffb3c6','#ff4d6d','#c9184a'],dir:'135deg'},
  {name:'Jade',colors:['#002b36','#2a9d8f','#e9c46a'],dir:'135deg'},
];
const SOLID_BG_COLORS = ['#000000','#ffffff','#1a1a2e','#0d1117','#1e1e1e','#0f0f23','#001d3d','#240046'];

function initBgThemes(){
  const presetGrid=document.getElementById('gradientPresets');
  GRADIENT_PRESETS.forEach(p=>{
    const div=document.createElement('div');div.className='grad-preset-swatch';
    div.style.background=`linear-gradient(${p.dir},${p.colors.join(',')})`;div.title=p.name;
    div.onclick=()=>{document.querySelectorAll('.grad-preset-swatch').forEach(s=>s.classList.remove('active'));div.classList.add('active');applyGradientBg(p.colors,p.dir);};
    presetGrid.appendChild(div);
  });
  const solidRow=document.getElementById('bgSolidPalette');
  SOLID_BG_COLORS.forEach(c=>{
    const sw=document.createElement('div');sw.className='pal-swatch';sw.style.background=c;sw.title=c;
    sw.onclick=()=>applySolidBg(c);solidRow.appendChild(sw);
  });
}
function applySolidBg(color){ensureCanvas();S.bgType='gradient';S.bgGradient={colors:[color,color],dir:'to right'};S.bgImage=null;redraw();saveHistory();showToast(`Background: ${color}`);}
function applyGradientBg(colors,dir){ensureCanvas();S.bgType='gradient';S.bgGradient={colors,dir};S.bgImage=null;redraw();saveHistory();showToast('Gradient background applied');}
function applyCustomBg(){
  const c1=document.getElementById('bgColor1').value,c2=document.getElementById('bgColor2').value,c3=document.getElementById('bgColor3').value,dir=document.getElementById('bgGradDir').value;
  ensureCanvas();S.bgType='gradient';S.bgGradient={colors:[c1,c2,c3],dir};S.bgImage=null;redraw();saveHistory();
}
function addColorBackground(){ensureCanvas();applyGradientBg(['#1a1a2e','#16213e','#0f3460'],'to bottom right');showToast('Color background added');}
function ensureCanvas(){
  if(canvas.width<10){
    canvas.width=1280;canvas.height=720;
    brushCanvas.width=1280;brushCanvas.height=720;
    polyCanvas.width=1280;polyCanvas.height=720;
    document.getElementById('canvasSize').textContent='1280 × 720';
    document.getElementById('dropZone').classList.add('hidden');
    document.getElementById('canvasWrapper').classList.remove('hidden');
    document.getElementById('statusText').textContent='Ready';
  }
}

// ══════════════════════════════════
// LOAD IMAGE
// ══════════════════════════════════
function loadImage(event){
  const file=event.target.files[0];if(!file)return;
  document.getElementById('fileName').textContent=file.name;
  const reader=new FileReader();
  reader.onload=e=>{
    const img=new Image();
    img.onload=()=>{
      S.bgImage=img;S.bgType='image';S.bgGradient=null;S.layers=[];S.fxSet.clear();S.fusionFxSet.clear();
      S.adjustments={brightness:100,contrast:100,saturate:100,hue:0,blur:0,sharpen:0,vignette:0,noise:0,temp:0};
      syncAdjUI();syncFxUI();clearBrushMask();
      const MAX_W=window.innerWidth-520,MAX_H=window.innerHeight-90;
      const ratio=Math.min(MAX_W/img.naturalWidth,MAX_H/img.naturalHeight,1);
      canvas.width=Math.round(img.naturalWidth*ratio);canvas.height=Math.round(img.naturalHeight*ratio);
      brushCanvas.width=canvas.width;brushCanvas.height=canvas.height;
      polyCanvas.width=canvas.width;polyCanvas.height=canvas.height;
      document.getElementById('canvasSize').textContent=`${img.naturalWidth} × ${img.naturalHeight}`;
      document.getElementById('dropZone').classList.add('hidden');
      document.getElementById('canvasWrapper').classList.remove('hidden');
      document.getElementById('statusText').textContent='Image loaded';
      redraw();renderLayers();saveHistory();showToast('✓ Image loaded');
    };
    img.src=e.target.result;
  };
  reader.readAsDataURL(file);
}

function addImageLayer(event){
  if(canvas.width<10){showToast('⚠ Load a background first');return;}
  const file=event.target.files[0];if(!file)return;
  const reader=new FileReader();
  reader.onload=e=>{
    const img=new Image();
    img.onload=()=>{
      const r=Math.min(canvas.width*0.5/img.naturalWidth,canvas.height*0.5/img.naturalHeight,1);
      const layer={id:S.nextId++,type:'img',img,name:file.name.substring(0,18),
        x:Math.round(canvas.width*0.25),y:Math.round(canvas.height*0.25),
        w:Math.round(img.naturalWidth*r),h:Math.round(img.naturalHeight*r),
        opacity:1,visible:true,blendMode:'source-over',angle:0};
      S.layers.push(layer);S.activeLayerId=layer.id;
      redraw();renderLayers();saveHistory();showToast('✓ Image layer added');
    };
    img.src=e.target.result;
  };
  reader.readAsDataURL(file);event.target.value='';
}

// ══════════════════════════════════
// ADJUSTMENTS & FX
// ══════════════════════════════════
function adj(key,val,labelId){S.adjustments[key]=parseFloat(val);document.getElementById(labelId).textContent=val;redraw();}
function toggleFx(name){
  if(S.fxSet.has(name)){S.fxSet.delete(name);document.getElementById('fx-'+name).classList.remove('active');}
  else{S.fxSet.add(name);document.getElementById('fx-'+name).classList.add('active');}
  redraw();saveHistory();
}

// ══════════════════════════════════
// FUSION EFFECTS
// ══════════════════════════════════
const FUSION_FX_PARAMS={
  glitch:{label:'Glitch Intensity',key:'intensity',min:1,max:20,default:5},
  chromatic:{label:'CA Shift (px)',key:'shift',min:1,max:15,default:3},
  bloom:{label:'Bloom Strength',key:'intensity',min:5,max:80,default:30},
  grain:{label:'Grain Amount',key:'amount',min:1,max:50,default:15},
  scanlines:{label:'Opacity',key:'opacity',min:5,max:80,default:30},
  duotone:{label:'Mix Ratio',key:'mix',min:0,max:100,default:80},
  halftone:{label:'Dot Size',key:'size',min:2,max:12,default:4},
  haze:{label:'Haze Amount',key:'amount',min:10,max:80,default:40},
};
function toggleFusionFx(name){
  const btn=document.getElementById('fusion-'+name);
  if(S.fusionFxSet.has(name)){S.fusionFxSet.delete(name);btn.classList.remove('active');}
  else{S.fusionFxSet.add(name);btn.classList.add('active');showFusionParams(name);}
  redraw();saveHistory();
}
function showFusionParams(name){
  const p=FUSION_FX_PARAMS[name];if(!p)return;
  const paramsDiv=document.getElementById('fusionParams'),content=document.getElementById('fusionParamContent');
  const param=S.fusionParams[name]||{},val=param[p.key]!=null?param[p.key]:p.default;
  content.innerHTML=`<div style="font-size:10px;font-weight:700;color:var(--ai-accent);margin-bottom:6px;">${name.toUpperCase()} — ${p.label}</div>
    <div class="range-row" style="margin:0;"><input type="range" min="${p.min}" max="${p.max}" value="${val}" style="flex:1;" oninput="updateFusionParam('${name}','${p.key}',this.value,this.nextElementSibling)"/><span class="range-val">${val}</span></div>
    ${name==='duotone'?`<div style="display:flex;gap:6px;margin-top:6px;align-items:center;"><input type="color" value="${S.fusionParams.duotone.color1||'#ff006e'}" oninput="S.fusionParams.duotone.color1=this.value;redraw()"/><span style="font-size:10px;color:var(--text-2);">Shadow</span><input type="color" value="${S.fusionParams.duotone.color2||'#3a86ff'}" oninput="S.fusionParams.duotone.color2=this.value;redraw()"/><span style="font-size:10px;color:var(--text-2);">Highlight</span></div>`:''}`;
  paramsDiv.classList.add('show');
}
function updateFusionParam(fx,key,val,label){if(!S.fusionParams[fx])S.fusionParams[fx]={};S.fusionParams[fx][key]=parseFloat(val);if(label)label.textContent=val;redraw();}

// ══════════════════════════════════
// REDRAW
// ══════════════════════════════════
function redraw(){
  if(canvas.width<10)return;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  const a=S.adjustments;
  // Background
  if(S.bgType==='gradient'&&S.bgGradient){
    const g=S.bgGradient;let grad;
    if(g.dir==='radial'){grad=ctx.createRadialGradient(canvas.width/2,canvas.height/2,0,canvas.width/2,canvas.height/2,Math.max(canvas.width,canvas.height)*.7);}
    else{const angle=g.dir==='to right'?[0,0,canvas.width,0]:g.dir==='to bottom'?[0,0,0,canvas.height]:[0,0,canvas.width,canvas.height];grad=ctx.createLinearGradient(...angle);}
    g.colors.forEach((c,i)=>grad.addColorStop(i/(g.colors.length-1),c));
    ctx.fillStyle=grad;ctx.fillRect(0,0,canvas.width,canvas.height);
  } else if(S.bgImage){
    let filterStr=`brightness(${a.brightness}%) contrast(${a.contrast}%) saturate(${a.saturate}%) hue-rotate(${a.hue}deg) blur(${a.blur}px)`;
    if(S.fxSet.has('grayscale'))filterStr+=' grayscale(100%)';
    if(S.fxSet.has('sepia'))filterStr+=' sepia(80%)';
    if(S.fxSet.has('invert'))filterStr+=' invert(100%)';
    if(S.fxSet.has('vivid'))filterStr+=' saturate(350%) contrast(115%)';
    if(S.fxSet.has('vintage'))filterStr+=' sepia(50%) contrast(90%) brightness(105%)';
    if(S.fxSet.has('chrome'))filterStr+=' saturate(0%) contrast(150%)';
    if(S.fxSet.has('fade'))filterStr+=' brightness(115%) contrast(80%) saturate(80%)';
    if(S.fxSet.has('cool'))filterStr+=' hue-rotate(20deg) saturate(120%)';
    ctx.filter=filterStr;ctx.drawImage(S.bgImage,0,0,canvas.width,canvas.height);ctx.filter='none';
  }
  if(S.bgImage&&a.temp!==0){ctx.save();ctx.globalCompositeOperation='multiply';if(a.temp>0)ctx.fillStyle=`rgba(255,${Math.round(200-a.temp)},0,${Math.abs(a.temp)/400})`;else ctx.fillStyle=`rgba(0,${Math.round(200+a.temp)},255,${Math.abs(a.temp)/400})`;ctx.fillRect(0,0,canvas.width,canvas.height);ctx.restore();}
  if(S.bgImage&&a.vignette>0){const grad=ctx.createRadialGradient(canvas.width/2,canvas.height/2,canvas.width*.2,canvas.width/2,canvas.height/2,canvas.width*.9);grad.addColorStop(0,'rgba(0,0,0,0)');grad.addColorStop(1,`rgba(0,0,0,${a.vignette/100})`);ctx.save();ctx.globalCompositeOperation='multiply';ctx.fillStyle=grad;ctx.fillRect(0,0,canvas.width,canvas.height);ctx.restore();}
  if(S.bgImage&&a.noise>0){const imageData=ctx.getImageData(0,0,canvas.width,canvas.height),d=imageData.data;for(let i=0;i<d.length;i+=4){const n=(Math.random()-.5)*a.noise;d[i]=Math.max(0,Math.min(255,d[i]+n));d[i+1]=Math.max(0,Math.min(255,d[i+1]+n));d[i+2]=Math.max(0,Math.min(255,d[i+2]+n));}ctx.putImageData(imageData,0,0);}
  // Image layers
  S.layers.filter(l=>l.type==='img'&&l.visible).forEach(l=>{
    ctx.save();ctx.globalAlpha=l.opacity;ctx.globalCompositeOperation=l.blendMode||'source-over';
    ctx.translate(l.x+l.w/2,l.y+l.h/2);if(l.angle)ctx.rotate(l.angle*Math.PI/180);
    ctx.drawImage(l.img,-l.w/2,-l.h/2,l.w,l.h);
    if(l.id===S.activeLayerId){ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';ctx.strokeStyle='#3b82f6';ctx.lineWidth=2;ctx.setLineDash([5,3]);ctx.strokeRect(-l.w/2,-l.h/2,l.w,l.h);ctx.setLineDash([]);}
    ctx.restore();
  });
  // Text layers
  S.layers.filter(l=>l.type==='text'&&l.visible).forEach(l=>{
    ctx.save();ctx.globalAlpha=l.opacity;
    const bold=l.styles.has('bold')?'bold ':'',italic=l.styles.has('italic')?'italic ':'';
    ctx.font=`${italic}${bold}${l.size}px ${l.font}`;ctx.letterSpacing=l.letterSpacing+'px';ctx.textBaseline='top';
    let fillStyle;
    if(l.colorMode==='gradient'){
      let gr;const tw=ctx.measureText(l.text).width;
      if(l.gradType==='radial'){gr=ctx.createRadialGradient(l.x,l.y,0,l.x,l.y,l.size*3);}
      else{const angle=l.gradType==='linear-tb'?[l.x,l.y,l.x,l.y+l.size]:l.gradType==='linear-diag'?[l.x,l.y,l.x+tw,l.y+l.size]:[l.x,l.y,l.x+tw,l.y];gr=ctx.createLinearGradient(...angle);}
      gr.addColorStop(0,l.gradColor1);gr.addColorStop(0.5,l.gradColor2);gr.addColorStop(1,l.gradColor3);fillStyle=gr;
    } else {fillStyle=l.color;}
    if(l.styles.has('shadow')){ctx.shadowColor='rgba(0,0,0,0.7)';ctx.shadowBlur=l.size*0.2;ctx.shadowOffsetX=l.size*0.05;ctx.shadowOffsetY=l.size*0.05;}
    if(l.styles.has('stroke')){ctx.strokeStyle=l.strokeColor;ctx.lineWidth=Math.max(1,l.size/14);ctx.strokeText(l.text,l.x,l.y);}
    ctx.fillStyle=fillStyle;ctx.fillText(l.text,l.x,l.y);
    if(l.id===S.activeLayerId){ctx.save();ctx.globalCompositeOperation='source-over';ctx.shadowBlur=0;ctx.strokeStyle='#3b82f6';ctx.lineWidth=1;ctx.setLineDash([4,3]);const tw2=ctx.measureText(l.text).width;ctx.strokeRect(l.x-3,l.y-3,tw2+6,l.size+8);ctx.setLineDash([]);ctx.restore();}
    ctx.restore();
  });
  applyFusionEffects();
  // Re-apply brush adjustments preview if mask active
  if(S.brushPreviewData){ctx.save();ctx.putImageData(S.brushPreviewData,0,0);ctx.restore();}
  drawHistogram();
}

// ══════════════════════════════════
// FUSION EFFECTS
// ══════════════════════════════════
function applyFusionEffects(){
  if(!S.fusionFxSet.size)return;
  if(S.fusionFxSet.has('grain')){const amount=S.fusionParams.grain?.amount||15;const iData=ctx.getImageData(0,0,canvas.width,canvas.height),d=iData.data;for(let i=0;i<d.length;i+=4){const n=(Math.random()-.5)*amount*2;d[i]=Math.max(0,Math.min(255,d[i]+n));d[i+1]=Math.max(0,Math.min(255,d[i+1]+n));d[i+2]=Math.max(0,Math.min(255,d[i+2]+n));}ctx.putImageData(iData,0,0);}
  if(S.fusionFxSet.has('scanlines')){const opacity=(S.fusionParams.scanlines?.opacity||30)/100;ctx.save();ctx.globalAlpha=opacity;for(let y=0;y<canvas.height;y+=2){ctx.fillStyle='rgba(0,0,0,0.7)';ctx.fillRect(0,y,canvas.width,1);}ctx.restore();}
  if(S.fusionFxSet.has('chromatic')){const shift=S.fusionParams.chromatic?.shift||3;const iData=ctx.getImageData(0,0,canvas.width,canvas.height);const result=ctx.createImageData(canvas.width,canvas.height);const d=iData.data,r=result.data;for(let y=0;y<canvas.height;y++){for(let x=0;x<canvas.width;x++){const i=(y*canvas.width+x)*4;const rxi=Math.min(canvas.width-1,x+shift),lxi=Math.max(0,x-shift);const ri=(y*canvas.width+rxi)*4,li=(y*canvas.width+lxi)*4;r[i]=d[ri];r[i+1]=d[i+1];r[i+2]=d[li+2];r[i+3]=d[i+3];}}ctx.putImageData(result,0,0);}
  if(S.fusionFxSet.has('bloom')){const strength=(S.fusionParams.bloom?.intensity||30)/100;ctx.save();ctx.filter=`blur(${Math.round(strength*12)}px) brightness(130%)`;ctx.globalCompositeOperation='screen';ctx.globalAlpha=strength*0.55;ctx.drawImage(canvas,0,0);ctx.restore();}
  if(S.fusionFxSet.has('glitch')){const intensity=S.fusionParams.glitch?.intensity||5;const numSlices=Math.floor(intensity/2)+2;for(let i=0;i<numSlices;i++){const y=Math.random()*canvas.height,h=Math.max(2,Math.random()*intensity*3),offset=(Math.random()-.5)*intensity*4;ctx.save();ctx.globalCompositeOperation='source-over';const sliceData=ctx.getImageData(0,y,canvas.width,h);ctx.putImageData(sliceData,offset,y);ctx.restore();}}
  if(S.fusionFxSet.has('duotone')){const c1=hexToRgb(S.fusionParams.duotone?.color1||'#ff006e'),c2=hexToRgb(S.fusionParams.duotone?.color2||'#3a86ff');const iData=ctx.getImageData(0,0,canvas.width,canvas.height),d=iData.data;for(let i=0;i<d.length;i+=4){const lum=(d[i]*0.299+d[i+1]*0.587+d[i+2]*0.114)/255;d[i]=Math.round(c1.r*(1-lum)+c2.r*lum);d[i+1]=Math.round(c1.g*(1-lum)+c2.g*lum);d[i+2]=Math.round(c1.b*(1-lum)+c2.b*lum);}ctx.putImageData(iData,0,0);}
  if(S.fusionFxSet.has('halftone')){const size=S.fusionParams.halftone?.size||4;const iData=ctx.getImageData(0,0,canvas.width,canvas.height),d=iData.data;ctx.save();ctx.fillStyle='#000';ctx.fillRect(0,0,canvas.width,canvas.height);for(let y=0;y<canvas.height;y+=size*2){for(let x=0;x<canvas.width;x+=size*2){const idx=(Math.floor(y)*canvas.width+Math.floor(x))*4,lum=(d[idx]*0.299+d[idx+1]*0.587+d[idx+2]*0.114)/255,r=lum*size;ctx.beginPath();ctx.arc(x+size,y+size,r,0,Math.PI*2);ctx.fillStyle=`rgb(${d[idx]},${d[idx+1]},${d[idx+2]})`;ctx.fill();}}ctx.restore();}
  if(S.fusionFxSet.has('haze')){const amount=(S.fusionParams.haze?.amount||40)/100;const grad=ctx.createLinearGradient(0,0,0,canvas.height);grad.addColorStop(0,`rgba(200,220,255,${amount*0.7})`);grad.addColorStop(1,`rgba(200,220,255,0)`);ctx.save();ctx.globalCompositeOperation='screen';ctx.fillStyle=grad;ctx.fillRect(0,0,canvas.width,canvas.height);ctx.restore();}
}
function hexToRgb(hex){return{r:parseInt(hex.slice(1,3),16),g:parseInt(hex.slice(3,5),16),b:parseInt(hex.slice(5,7),16)};}

// ══════════════════════════════════
// HISTOGRAM
// ══════════════════════════════════
function drawHistogram(){
  if(canvas.width<10)return;
  const w=hCanvas.width=hCanvas.offsetWidth||200,h=hCanvas.height=50;
  hCtx.clearRect(0,0,w,h);
  try{
    const imgData=ctx.getImageData(0,0,canvas.width,canvas.height);
    const r=new Uint32Array(256),g=new Uint32Array(256),b=new Uint32Array(256);
    for(let i=0;i<imgData.data.length;i+=4){r[imgData.data[i]]++;g[imgData.data[i+1]]++;b[imgData.data[i+2]]++;}
    const max=Math.max(...r,...g,...b)||1;
    const drawChan=(data,color)=>{hCtx.beginPath();hCtx.moveTo(0,h);for(let i=0;i<256;i++){hCtx.lineTo(i*(w/255),h-(data[i]/max)*h);}hCtx.lineTo(w,h);hCtx.closePath();hCtx.fillStyle=color;hCtx.fill();};
    drawChan(r,'rgba(239,68,68,0.45)');drawChan(g,'rgba(34,197,94,0.45)');drawChan(b,'rgba(59,130,246,0.55)');
  }catch(e){}
}

// ══════════════════════════════════════
// ██████ BRUSH TOOL ██████
// ══════════════════════════════════════
function activateBrush(){
  if(canvas.width<10){showToast('⚠ Load a background first');return;}
  S.brushActive=true;S.brushMode='paint';
  brushCanvas.classList.add('active');
  document.getElementById('brushActivateBtn').style.display='none';
  document.getElementById('brushClearBtn').style.display='';
  document.getElementById('brushModeOff').style.display='';
  document.getElementById('brushModePaint').style.display='';
  document.getElementById('brushModeErase').style.display='';
  document.getElementById('brushModePaint').classList.add('active');
  document.getElementById('brushModeOff').classList.remove('active');
  document.getElementById('brushModeStatus').style.display='';
  showToast('🖌 Brush active — paint a mask to select areas');
}

function setBrushMode(mode){
  if(mode==='off'){deactivateBrush();return;}
  S.brushMode=mode;
  document.querySelectorAll('.brush-mode-btn').forEach(b=>b.classList.remove('active'));
  document.getElementById('brushMode'+mode.charAt(0).toUpperCase()+mode.slice(1)).classList.add('active');
}

function deactivateBrush(){
  S.brushActive=false;S.brushMode='off';
  brushCanvas.classList.remove('active');
  document.getElementById('brushActivateBtn').style.display='';
  document.getElementById('brushClearBtn').style.display='none';
  document.getElementById('brushModeOff').style.display='none';
  document.getElementById('brushModePaint').style.display='none';
  document.getElementById('brushModeErase').style.display='none';
  document.getElementById('brushModeStatus').style.display='none';
  brushCursor.classList.remove('visible');
}

function updateBrushSize(val){
  S.brushSize=parseInt(val);document.getElementById('brushSizeVal').textContent=val;
  brushCursor.style.width=val+'px';brushCursor.style.height=val+'px';
}

function clearBrushMask(){
  brushCtx.clearRect(0,0,brushCanvas.width,brushCanvas.height);
  S.brushMaskData=null;S.brushPreviewData=null;
  document.getElementById('brushObjPanel').classList.remove('show');
  resetBrushAdjustments();
  redraw();showToast('Brush mask cleared');
}

// Brush canvas events
brushCanvas.addEventListener('mouseenter',e=>{if(S.brushActive){brushCursor.classList.add('visible');}});
brushCanvas.addEventListener('mouseleave',()=>{brushCursor.classList.remove('visible');S.brushPainting=false;});
brushCanvas.addEventListener('mousemove',e=>{
  if(!S.brushActive)return;
  const rect=brushCanvas.getBoundingClientRect();
  const x=e.clientX-rect.left,y=e.clientY-rect.top;
  brushCursor.style.left=e.clientX+'px';brushCursor.style.top=e.clientY+'px';
  document.getElementById('coordInfo').textContent=`x:${Math.round(x)} y:${Math.round(y)}`;
  if(S.brushPainting)paintBrush(e);
});
brushCanvas.addEventListener('mousedown',e=>{if(!S.brushActive)return;S.brushPainting=true;paintBrush(e);});
brushCanvas.addEventListener('mouseup',()=>{
  if(!S.brushActive)return;
  S.brushPainting=false;
  // Check if we have any painted pixels
  const data=brushCtx.getImageData(0,0,brushCanvas.width,brushCanvas.height);
  let hasPaint=false;for(let i=3;i<data.data.length;i+=4){if(data.data[i]>10){hasPaint=true;break;}}
  if(hasPaint){S.brushMaskData=data;document.getElementById('brushObjPanel').classList.add('show');showToast('✓ Area selected — adjust properties below');}
});

function paintBrush(e){
  const rect=brushCanvas.getBoundingClientRect();
  const cx=(e.clientX-rect.left)*(brushCanvas.width/rect.width);
  const cy=(e.clientY-rect.top)*(brushCanvas.height/rect.height);
  const size=S.brushSize;
  const softness=parseInt(document.getElementById('brushSoft').value)/100;
  const opacity=parseInt(document.getElementById('brushOpacity').value)/100;
  brushCtx.save();
  if(S.brushMode==='erase'){
    brushCtx.globalCompositeOperation='destination-out';
    brushCtx.beginPath();brushCtx.arc(cx,cy,size/2,0,Math.PI*2);
    brushCtx.fillStyle='rgba(255,255,255,1)';brushCtx.fill();
  } else {
    brushCtx.globalCompositeOperation='source-over';
    // Soft brush with radial gradient
    const grad=brushCtx.createRadialGradient(cx,cy,0,cx,cy,size/2);
    const inner=1-softness*0.8;
    grad.addColorStop(0,`rgba(245,158,11,${opacity})`);
    grad.addColorStop(inner,`rgba(245,158,11,${opacity*0.5})`);
    grad.addColorStop(1,'rgba(245,158,11,0)');
    brushCtx.beginPath();brushCtx.arc(cx,cy,size/2,0,Math.PI*2);
    brushCtx.fillStyle=grad;brushCtx.fill();
  }
  brushCtx.restore();
}

function applyBrushAdjustments(){
  if(!S.brushMaskData)return;
  const br=parseInt(document.getElementById('objBrightness').value);
  const co=parseInt(document.getElementById('objContrast').value);
  const sa=parseInt(document.getElementById('objSaturate').value);
  const bl=parseInt(document.getElementById('objBlur').value);
  const sh=parseInt(document.getElementById('objShadow').value);
  const tint=document.getElementById('objColorTint').value;
  const tintStr=parseInt(document.getElementById('objTintStrength').value)/100;
  document.getElementById('objBrV').textContent=br;
  document.getElementById('objCoV').textContent=co;
  document.getElementById('objSaV').textContent=sa;
  document.getElementById('objBlV').textContent=bl;
  document.getElementById('objShV').textContent=sh;
  document.getElementById('objTiV').textContent=Math.round(tintStr*100)+'%';

  // Get original canvas
  redraw();
  const origData=ctx.getImageData(0,0,canvas.width,canvas.height);
  const maskData=brushCtx.getImageData(0,0,brushCanvas.width,brushCanvas.height);

  // Create temp canvas for filtered region
  const tmp=document.createElement('canvas');tmp.width=canvas.width;tmp.height=canvas.height;
  const tc=tmp.getContext('2d');
  let filterStr=`brightness(${br}%) contrast(${co}%) saturate(${sa}%)`;
  if(bl>0)filterStr+=` blur(${bl}px)`;
  tc.filter=filterStr;tc.drawImage(canvas,0,0);tc.filter='none';

  // Shadow effect
  if(sh>0){tc.save();tc.shadowColor='rgba(0,0,0,0.8)';tc.shadowBlur=sh;tc.shadowOffsetX=sh/3;tc.shadowOffsetY=sh/3;tc.drawImage(canvas,0,0);tc.restore();}

  // Tint
  if(tintStr>0){const tr=hexToRgb(tint);tc.save();tc.globalCompositeOperation='multiply';tc.globalAlpha=tintStr;tc.fillStyle=tint;tc.fillRect(0,0,canvas.width,canvas.height);tc.restore();}

  const filtData=tc.getImageData(0,0,canvas.width,canvas.height);
  const result=ctx.createImageData(canvas.width,canvas.height);
  const od=origData.data,fd=filtData.data,md=maskData.data,rd=result.data;

  for(let i=0;i<od.length;i+=4){
    const maskAlpha=md[i+3]/255;
    rd[i]=Math.round(od[i]*(1-maskAlpha)+fd[i]*maskAlpha);
    rd[i+1]=Math.round(od[i+1]*(1-maskAlpha)+fd[i+1]*maskAlpha);
    rd[i+2]=Math.round(od[i+2]*(1-maskAlpha)+fd[i+2]*maskAlpha);
    rd[i+3]=od[i+3];
  }
  S.brushPreviewData=result;
  ctx.putImageData(result,0,0);
  drawHistogram();
}

function resetBrushAdjustments(){
  ['objBrightness','objContrast','objSaturate'].forEach(id=>document.getElementById(id).value=100);
  ['objBlur','objShadow','objTintStrength'].forEach(id=>document.getElementById(id).value=0);
  document.getElementById('objBrV').textContent='100';document.getElementById('objCoV').textContent='100';
  document.getElementById('objSaV').textContent='100';document.getElementById('objBlV').textContent='0';
  document.getElementById('objShV').textContent='0';document.getElementById('objTiV').textContent='0%';
  S.brushPreviewData=null;redraw();
}

function commitBrushAdjustments(){
  if(!S.brushPreviewData)return;
  const url=canvas.toDataURL();
  const img=new Image();img.onload=()=>{S.bgImage=img;S.bgType='image';S.bgGradient=null;S.brushPreviewData=null;clearBrushMask();redraw();saveHistory();showToast('✓ Object adjustments baked');};
  img.src=url;
}

function applyObjEffect(effect){
  if(!S.brushMaskData){showToast('⚠ Paint a selection first');return;}
  redraw();
  const origData=ctx.getImageData(0,0,canvas.width,canvas.height);
  const maskData=brushCtx.getImageData(0,0,brushCanvas.width,brushCanvas.height);
  const result=ctx.createImageData(canvas.width,canvas.height);
  const od=origData.data,md=maskData.data,rd=result.data;

  for(let i=0;i<od.length;i+=4){rd[i]=od[i];rd[i+1]=od[i+1];rd[i+2]=od[i+2];rd[i+3]=od[i+3];}

  for(let y=0;y<canvas.height;y++){
    for(let x=0;x<canvas.width;x++){
      const i=(y*canvas.width+x)*4,a=md[i+3]/255;if(a<0.1)continue;
      if(effect==='pixelate'){const px=8,bx=Math.floor(x/px)*px,by=Math.floor(y/px)*px;const bi=(by*canvas.width+bx)*4;rd[i]=Math.round(od[i]*(1-a)+od[bi]*a);rd[i+1]=Math.round(od[i+1]*(1-a)+od[bi+1]*a);rd[i+2]=Math.round(od[i+2]*(1-a)+od[bi+2]*a);}
      else if(effect==='noir'){const lum=od[i]*0.299+od[i+1]*0.587+od[i+2]*0.114;rd[i]=Math.round(od[i]*(1-a)+lum*a);rd[i+1]=Math.round(od[i+1]*(1-a)+lum*a);rd[i+2]=Math.round(od[i+2]*(1-a)+lum*a);}
      else if(effect==='glow'){rd[i]=Math.min(255,Math.round(od[i]+80*a));rd[i+1]=Math.min(255,Math.round(od[i+1]+60*a));rd[i+2]=Math.min(255,Math.round(od[i+2]+40*a));}
      else if(effect==='outline'){const neighbors=[[1,0],[-1,0],[0,1],[0,-1]];let edge=false;for(const[dx,dy]of neighbors){const nx=x+dx,ny=y+dy;if(nx>=0&&nx<canvas.width&&ny>=0&&ny<canvas.height){const ni=(ny*canvas.width+nx)*4;if(md[ni+3]<10){edge=true;break;}}}if(edge){rd[i]=255;rd[i+1]=255;rd[i+2]=255;}}
      else if(effect==='emboss'){const ni=(y*canvas.width+Math.min(canvas.width-1,x+1))*4,pi=(y*canvas.width+Math.max(0,x-1))*4;const emboss=((od[ni]-od[pi])*a+128);rd[i]=Math.min(255,Math.max(0,Math.round(emboss)));rd[i+1]=rd[i];rd[i+2]=rd[i];}
      else if(effect==='haze'){rd[i]=Math.round(od[i]*(1-a*0.5)+(200*a*0.5));rd[i+1]=Math.round(od[i+1]*(1-a*0.5)+(220*a*0.5));rd[i+2]=Math.round(od[i+2]*(1-a*0.4)+(255*a*0.4));}
    }
  }
  ctx.putImageData(result,0,0);
  const url=canvas.toDataURL();
  const img=new Image();img.onload=()=>{S.bgImage=img;S.bgType='image';S.bgGradient=null;S.brushPreviewData=null;clearBrushMask();redraw();saveHistory();showToast(`✓ ${effect} effect applied to selection`);};
  img.src=url;
}

// ══════════════════════════════════
// TEXT TOOL
// ══════════════════════════════════
function addText(){
  if(canvas.width<10){showToast('⚠ Create a background first');return;}
  const text=document.getElementById('textInput').value.trim();if(!text){showToast('⚠ Enter some text');return;}
  const layer={id:S.nextId++,type:'text',text,font:document.getElementById('fontSelect').value,
    size:parseInt(document.getElementById('fontSizeRange').value),
    letterSpacing:parseInt(document.getElementById('letterSpacing').value),
    color:document.getElementById('textColor').value,
    strokeColor:document.getElementById('textStrokeColor').value,
    opacity:parseInt(document.getElementById('textOpacity').value)/100,
    colorMode:S.colorMode,gradColor1:document.getElementById('gradColor1').value,
    gradColor2:document.getElementById('gradColor2').value,gradColor3:document.getElementById('gradColor3').value,
    gradType:document.getElementById('gradType').value,
    styles:new Set(S.textStyles),x:Math.round(canvas.width*0.08),y:Math.round(canvas.height*0.08),
    visible:true,name:text.substring(0,18)};
  S.layers.push(layer);S.activeLayerId=layer.id;
  redraw();renderLayers();saveHistory();showToast(`✓ Text "${text.substring(0,16)}" added`);
}
function toggleTextStyle(s){const btn=document.getElementById('tb-'+s);if(S.textStyles.has(s)){S.textStyles.delete(s);btn.classList.remove('active');}else{S.textStyles.add(s);btn.classList.add('active');}}
function switchColorMode(mode){S.colorMode=mode;document.getElementById('tab-solid').classList.toggle('active',mode==='solid');document.getElementById('tab-gradient').classList.toggle('active',mode==='gradient');document.getElementById('solidMode').style.display=mode==='solid'?'':'none';document.getElementById('gradientMode').style.display=mode==='gradient'?'':'none';}
function updateGradPreview(){const c1=document.getElementById('gradColor1').value,c2=document.getElementById('gradColor2').value,c3=document.getElementById('gradColor3').value,type=document.getElementById('gradType').value;let bg=type==='radial'?`radial-gradient(circle,${c1},${c2},${c3})`:type==='linear-tb'?`linear-gradient(to bottom,${c1},${c2},${c3})`:type==='linear-diag'?`linear-gradient(135deg,${c1},${c2},${c3})`:`linear-gradient(to right,${c1},${c2},${c3})`;document.getElementById('gradPreview').style.background=bg;}
const PALETTE=['#ffffff','#000000','#ff6b6b','#ffd93d','#6bcb77','#4d96ff','#c77dff','#ff9a3c','#ff4d6d','#06d6a0'];
(function initPalette(){const row=document.getElementById('quickPalette');PALETTE.forEach(c=>{const s=document.createElement('div');s.className='pal-swatch';s.style.background=c;s.title=c;s.onclick=()=>{document.getElementById('textColor').value=c;};row.appendChild(s);});updateGradPreview();initBgThemes();})();

// ══════════════════════════════════
// TEXT EDIT POPUP
// ══════════════════════════════════
canvas.addEventListener('dblclick',e=>{
  if(S.brushActive)return;
  const{mx,my}=getMouse(e);
  for(let i=S.layers.length-1;i>=0;i--){const l=S.layers[i];if(!l.visible||l.type!=='text')continue;if(hitTest(l,mx,my)){openTextEdit(l,e.clientX,e.clientY);break;}}
});
function openTextEdit(layer,cx,cy){
  S.editingLayerId=layer.id;
  const popup=document.getElementById('textEditPopup');
  document.getElementById('editTextContent').value=layer.text;
  document.getElementById('editFontSelect').value=layer.font;
  document.getElementById('editFontSize').value=layer.size;document.getElementById('editFontSizeVal').textContent=layer.size+'px';
  document.getElementById('editLetterSpacing').value=layer.letterSpacing||0;document.getElementById('editLsVal').textContent=layer.letterSpacing||0;
  document.getElementById('editOpacity').value=Math.round((layer.opacity||1)*100);document.getElementById('editOpVal').textContent=Math.round((layer.opacity||1)*100)+'%';
  document.getElementById('editTextColor').value=layer.color||'#ffffff';document.getElementById('editStrokeColor').value=layer.strokeColor||'#000000';
  ['bold','italic','shadow','stroke'].forEach(s=>{const btn=document.getElementById('edit-tb-'+s);if(layer.styles.has(s))btn.classList.add('active');else btn.classList.remove('active');});
  const pw=270,ph=320;let px=cx+10,py=cy-ph/2;if(px+pw>window.innerWidth)px=cx-pw-10;if(py<10)py=10;if(py+ph>window.innerHeight)py=window.innerHeight-ph-10;
  popup.style.left=px+'px';popup.style.top=py+'px';popup.classList.add('show');document.getElementById('editTextContent').focus();
}
function toggleEditStyle(s){const layer=S.layers.find(l=>l.id===S.editingLayerId);if(!layer)return;const btn=document.getElementById('edit-tb-'+s);if(layer.styles.has(s)){layer.styles.delete(s);btn.classList.remove('active');}else{layer.styles.add(s);btn.classList.add('active');}liveEditText();}
function liveEditText(){const layer=S.layers.find(l=>l.id===S.editingLayerId);if(!layer)return;layer.text=document.getElementById('editTextContent').value||layer.text;layer.font=document.getElementById('editFontSelect').value;layer.size=parseInt(document.getElementById('editFontSize').value);layer.letterSpacing=parseInt(document.getElementById('editLetterSpacing').value);layer.opacity=parseInt(document.getElementById('editOpacity').value)/100;layer.color=document.getElementById('editTextColor').value;layer.strokeColor=document.getElementById('editStrokeColor').value;document.getElementById('editFontSizeVal').textContent=layer.size+'px';document.getElementById('editLsVal').textContent=layer.letterSpacing;document.getElementById('editOpVal').textContent=Math.round(layer.opacity*100)+'%';layer.name=layer.text.substring(0,18);redraw();renderLayers();}
function commitTextEdit(){closeTextEdit(true);}
function closeTextEdit(save=false){if(save)saveHistory();document.getElementById('textEditPopup').classList.remove('show');S.editingLayerId=null;}

// ══════════════════════════════════
// LAYERS PANEL
// ══════════════════════════════════
function renderLayers(){
  const list=document.getElementById('layersList');list.innerHTML='';
  if(!S.layers.length){list.innerHTML='<p style="font-size:11px;color:var(--text-3);text-align:center;padding:8px;">No layers yet</p>';return;}
  [...S.layers].reverse().forEach((l)=>{
    const item=document.createElement('div');item.className='layer-item'+(l.id===S.activeLayerId?' active':'');item.draggable=true;item.dataset.id=l.id;
    const typeLabel=l.type==='text'?'<span class="layer-type lt-text">T</span>':l.type==='img'?'<span class="layer-type lt-img">IMG</span>':'<span class="layer-type lt-bg">BG</span>';
    item.innerHTML=`<span class="layer-drag-handle">⠿</span>${typeLabel}<span title="${l.name||l.text}">${l.name||l.text}</span>
      <div class="layer-up-dn"><span class="layer-arrow" onclick="moveLayer(${l.id},1);event.stopPropagation();">▲</span><span class="layer-arrow" onclick="moveLayer(${l.id},-1);event.stopPropagation();">▼</span></div>
      <span class="layer-eye" onclick="toggleLayerVisibility(${l.id});event.stopPropagation();">${l.visible?'👁':'🙈'}</span>
      <span class="layer-remove" onclick="removeLayer(${l.id});event.stopPropagation();">×</span>`;
    item.onclick=()=>{S.activeLayerId=l.id;renderLayers();redraw();};
    item.addEventListener('dragstart',e=>{S.layerDragSrc=l.id;item.style.opacity='0.5';e.dataTransfer.effectAllowed='move';});
    item.addEventListener('dragend',()=>{item.style.opacity='1';document.querySelectorAll('.layer-item').forEach(i=>i.classList.remove('drag-over'));});
    item.addEventListener('dragover',e=>{e.preventDefault();e.dataTransfer.dropEffect='move';document.querySelectorAll('.layer-item').forEach(i=>i.classList.remove('drag-over'));item.classList.add('drag-over');});
    item.addEventListener('drop',e=>{e.preventDefault();if(S.layerDragSrc===l.id)return;const srcIdx=S.layers.findIndex(x=>x.id===S.layerDragSrc),dstIdx=S.layers.findIndex(x=>x.id===l.id);if(srcIdx<0||dstIdx<0)return;const[moved]=S.layers.splice(srcIdx,1);S.layers.splice(dstIdx,0,moved);S.layerDragSrc=null;renderLayers();redraw();saveHistory();showToast('Layer reordered');});
    list.appendChild(item);
  });
}
function moveLayer(id,dir){const idx=S.layers.findIndex(l=>l.id===id);if(idx<0)return;const newIdx=idx+dir;if(newIdx<0||newIdx>=S.layers.length)return;[S.layers[idx],S.layers[newIdx]]=[S.layers[newIdx],S.layers[idx]];renderLayers();redraw();saveHistory();}
function removeLayer(id){S.layers=S.layers.filter(l=>l.id!==id);if(S.activeLayerId===id)S.activeLayerId=null;redraw();renderLayers();saveHistory();}
function toggleLayerVisibility(id){const l=S.layers.find(x=>x.id===id);if(l){l.visible=!l.visible;redraw();renderLayers();}}

// ══════════════════════════════════
// POLYGON MASK / CUT TOOL
// ══════════════════════════════════
function startPolygon(){if(canvas.width<10){showToast('⚠ Load a background first');return;}S.polyActive=true;S.polyPoints=[];polyCanvas.classList.add('active');document.getElementById('polyStartBtn').disabled=true;document.getElementById('polyCloseBtn').disabled=false;document.getElementById('polyCancelBtn').disabled=false;document.getElementById('polyPointCount').textContent='0 points — click to add';}
polyCanvas.addEventListener('click',e=>{if(!S.polyActive)return;const rect=polyCanvas.getBoundingClientRect();const x=(e.clientX-rect.left)*(polyCanvas.width/rect.width),y=(e.clientY-rect.top)*(polyCanvas.height/rect.height);S.polyPoints.push({x,y});drawPolyPreview();document.getElementById('polyPointCount').textContent=`${S.polyPoints.length} points placed`;if(S.polyPoints.length>=3)document.getElementById('polyCloseBtn').disabled=false;});
polyCanvas.addEventListener('mousemove',e=>{if(!S.polyActive||!S.polyPoints.length)return;const rect=polyCanvas.getBoundingClientRect();const mx=(e.clientX-rect.left)*(polyCanvas.width/rect.width),my=(e.clientY-rect.top)*(polyCanvas.height/rect.height);drawPolyPreview(mx,my);});
function drawPolyPreview(mx,my){polyCtx.clearRect(0,0,polyCanvas.width,polyCanvas.height);if(!S.polyPoints.length)return;polyCtx.save();polyCtx.strokeStyle='#f59e0b';polyCtx.lineWidth=2;polyCtx.setLineDash([5,3]);polyCtx.fillStyle='rgba(245,158,11,0.15)';polyCtx.beginPath();polyCtx.moveTo(S.polyPoints[0].x,S.polyPoints[0].y);S.polyPoints.forEach(p=>polyCtx.lineTo(p.x,p.y));if(mx!=null)polyCtx.lineTo(mx,my);polyCtx.closePath();polyCtx.fill();polyCtx.stroke();S.polyPoints.forEach((p,i)=>{polyCtx.beginPath();polyCtx.arc(p.x,p.y,5,0,Math.PI*2);polyCtx.fillStyle=i===0?'#22c55e':'#f59e0b';polyCtx.fill();polyCtx.strokeStyle='#fff';polyCtx.lineWidth=1;polyCtx.stroke();});polyCtx.restore();}
function closePolygon(){if(S.polyPoints.length<3){showToast('⚠ Need at least 3 points');return;}applyPolygonMask(document.getElementById('polyMode').value);cancelPolygon();}
function applyPolygonMask(mode){
  const pts=S.polyPoints;ctx.save();ctx.beginPath();ctx.moveTo(pts[0].x,pts[0].y);pts.forEach(p=>ctx.lineTo(p.x,p.y));ctx.closePath();
  if(mode==='cut'){ctx.globalCompositeOperation='destination-out';ctx.fill();}
  else if(mode==='keep'){const tmp=document.createElement('canvas');tmp.width=canvas.width;tmp.height=canvas.height;const tc=tmp.getContext('2d');tc.drawImage(canvas,0,0);ctx.clearRect(0,0,canvas.width,canvas.height);ctx.save();ctx.beginPath();ctx.moveTo(pts[0].x,pts[0].y);pts.forEach(p=>ctx.lineTo(p.x,p.y));ctx.closePath();ctx.clip();ctx.drawImage(tmp,0,0);ctx.restore();}
  else if(mode==='blur'){ctx.save();ctx.clip();ctx.filter='blur(12px)';ctx.drawImage(canvas,0,0);ctx.restore();}
  else if(mode==='darken'){ctx.globalCompositeOperation='multiply';ctx.fillStyle='rgba(0,0,0,0.6)';ctx.fill();}
  else if(mode==='pixelate'){ctx.save();ctx.clip();const bx=Math.min(...pts.map(p=>p.x)),by=Math.min(...pts.map(p=>p.y)),bw=Math.max(...pts.map(p=>p.x))-bx,bh=Math.max(...pts.map(p=>p.y))-by,px=12;for(let x=bx;x<bx+bw;x+=px){for(let y=by;y<by+bh;y+=px){try{const pix=ctx.getImageData(x,y,1,1).data;ctx.fillStyle=`rgba(${pix[0]},${pix[1]},${pix[2]},${pix[3]/255})`;ctx.fillRect(x,y,px,px);}catch(e){}}}ctx.restore();}
  ctx.restore();
  const url=canvas.toDataURL('image/png');const img=new Image();img.onload=()=>{S.bgImage=img;S.bgType='image';S.bgGradient=null;redraw();saveHistory();};img.src=url;
  showToast(`✓ Polygon ${mode} applied`);
}
function cancelPolygon(){S.polyActive=false;S.polyPoints=[];polyCtx.clearRect(0,0,polyCanvas.width,polyCanvas.height);polyCanvas.classList.remove('active');document.getElementById('polyStartBtn').disabled=false;document.getElementById('polyCloseBtn').disabled=true;document.getElementById('polyCancelBtn').disabled=true;document.getElementById('polyPointCount').textContent='0 points placed';}

// ══════════════════════════════════
// CANVAS MOUSE (drag layers)
// ══════════════════════════════════
canvas.addEventListener('mousedown',e=>{
  if(S.polyActive||S.brushActive)return;
  const{mx,my}=getMouse(e);
  for(let i=S.layers.length-1;i>=0;i--){const l=S.layers[i];if(!l.visible)continue;if(hitTest(l,mx,my)){S.dragging=l;S.activeLayerId=l.id;S.dragOffX=mx-l.x;S.dragOffY=my-l.y;canvas.style.cursor='grabbing';renderLayers();redraw();break;}}
});
canvas.addEventListener('mousemove',e=>{
  const{mx,my}=getMouse(e);
  if(S.dragging){S.dragging.x=Math.round(mx-S.dragOffX);S.dragging.y=Math.round(my-S.dragOffY);redraw();}
  document.getElementById('coordInfo').textContent=`x:${Math.round(mx)} y:${Math.round(my)}`;
});
canvas.addEventListener('mouseup',()=>{if(S.dragging){saveHistory();S.dragging=null;canvas.style.cursor='crosshair';}});
canvas.addEventListener('mouseleave',()=>{if(S.dragging){S.dragging=null;canvas.style.cursor='crosshair';}});
canvas.addEventListener('wheel',e=>{e.preventDefault();const l=S.layers.find(x=>x.id===S.activeLayerId&&x.type==='img');if(!l)return;const factor=e.deltaY<0?1.05:0.95,cx=l.x+l.w/2,cy=l.y+l.h/2;l.w=Math.max(10,Math.round(l.w*factor));l.h=Math.max(10,Math.round(l.h*factor));l.x=Math.round(cx-l.w/2);l.y=Math.round(cy-l.h/2);redraw();},{passive:false});
function getMouse(e){const rect=canvas.getBoundingClientRect();return{mx:(e.clientX-rect.left)*(canvas.width/rect.width),my:(e.clientY-rect.top)*(canvas.height/rect.height)};}
function hitTest(l,mx,my){if(l.type==='img')return mx>=l.x&&mx<=l.x+l.w&&my>=l.y&&my<=l.y+l.h;if(l.type==='text'){ctx.font=`${l.size}px ${l.font}`;const tw=ctx.measureText(l.text).width;return mx>=l.x&&mx<=l.x+tw&&my>=l.y&&my<=l.y+l.size*1.2;}return false;}

// ══════════════════════════════════
// TRANSFORM
// ══════════════════════════════════
function flipH(){if(!S.bgImage&&S.bgType!=='gradient')return;const tmp=document.createElement('canvas');tmp.width=canvas.width;tmp.height=canvas.height;const tc=tmp.getContext('2d');tc.scale(-1,1);tc.drawImage(canvas,-canvas.width,0);const img=new Image();img.onload=()=>{S.bgImage=img;S.bgType='image';S.bgGradient=null;redraw();saveHistory();};img.src=tmp.toDataURL();}
function flipV(){if(!S.bgImage&&S.bgType!=='gradient')return;const tmp=document.createElement('canvas');tmp.width=canvas.width;tmp.height=canvas.height;const tc=tmp.getContext('2d');tc.scale(1,-1);tc.drawImage(canvas,0,-canvas.height);const img=new Image();img.onload=()=>{S.bgImage=img;S.bgType='image';S.bgGradient=null;redraw();saveHistory();};img.src=tmp.toDataURL();}
function rotate(deg){if(!S.bgImage&&S.bgType!=='gradient')return;const tmp=document.createElement('canvas');const swap=deg===90||deg===-90;tmp.width=swap?canvas.height:canvas.width;tmp.height=swap?canvas.width:canvas.height;const tc=tmp.getContext('2d');tc.translate(tmp.width/2,tmp.height/2);tc.rotate(deg*Math.PI/180);tc.drawImage(canvas,-canvas.width/2,-canvas.height/2);const img=new Image();img.onload=()=>{canvas.width=tmp.width;canvas.height=tmp.height;brushCanvas.width=tmp.width;brushCanvas.height=tmp.height;polyCanvas.width=tmp.width;polyCanvas.height=tmp.height;S.bgImage=img;S.bgType='image';S.bgGradient=null;redraw();saveHistory();};img.src=tmp.toDataURL();}

// ══════════════════════════════════
// AI QUICK ACTIONS
// ══════════════════════════════════
function removeBackground(){if(canvas.width<10){showToast('⚠ Load a background first');return;}showSpinner('Removing background…');setTimeout(()=>{hideSpinner();showToast('✓ BG removed — integrate remove.bg API here');},2200);}
function aiEnhance(){if(canvas.width<10){showToast('⚠ Load a background first');return;}showSpinner('AI Enhancing…');setTimeout(()=>{S.adjustments.saturate=130;S.adjustments.contrast=110;S.adjustments.brightness=105;syncAdjUI();redraw();hideSpinner();saveHistory();showToast('✨ AI Enhanced!');},2500);}
function aiUpscale(){if(canvas.width<10){showToast('⚠ Load a background first');return;}showSpinner('Upscaling 2× with AI…');setTimeout(()=>{hideSpinner();showToast('✓ Upscale — integrate Real-ESRGAN API here');},2800);}

// ══════════════════════════════════
// ██ AI MODEL MODAL ██
// ══════════════════════════════════
function openAiModelModal(){document.getElementById('aiModelModal').classList.add('show');}
function closeAiModelModal(){if(S.modalGenerating)return;document.getElementById('aiModelModal').classList.remove('show');}

function selectModel(el){
  document.querySelectorAll('.model-card').forEach(c=>c.classList.remove('selected'));
  el.classList.add('selected');S.selectedModel=el.dataset.model;
  updateApiKeySection();
}

function updateApiKeySection(){
  const m=S.selectedModel;
  const label=document.getElementById('apiKeyLabel');
  const wrap=document.getElementById('apiKeyInputWrap');
  const icon=document.getElementById('apiKeyIcon');
  const saved=document.getElementById('apiKeySavedNote');
  const icons={nano_banana:'🍌',gpt4o:'🤖',dalle3:'🎨',stability:'🌀'};
  const labels={nano_banana:'Nano Banana uses built-in Claude API — no key needed',gpt4o:'OpenAI API Key (starts with sk-...)',dalle3:'OpenAI API Key (same key for DALL·E 3)',stability:'Stability AI API Key'};
  icon.textContent=icons[m];label.textContent=labels[m];
  if(m==='nano_banana'){wrap.style.display='none';saved.style.display='none';}
  else{wrap.style.display='flex';document.getElementById('apiKeyInput').value=S.apiKeys[m]||'';saved.style.display=S.apiKeys[m]?'':'none';}
}

function toggleApiKeyVisibility(){const inp=document.getElementById('apiKeyInput');const btn=inp.nextElementSibling;inp.type=inp.type==='password'?'text':'password';btn.textContent=inp.type==='password'?'Show':'Hide';}

function saveApiKey(){
  const key=document.getElementById('apiKeyInput').value.trim();
  if(!key){showToast('⚠ Enter an API key first');return;}
  S.apiKeys[S.selectedModel]=key;
  document.getElementById('apiKeySavedNote').style.display='';
  showToast('✓ API key saved for this session');
}

function selectModalStyle(el){document.querySelectorAll('#modalStyleGrid .style-preset').forEach(p=>p.classList.remove('selected'));el.classList.add('selected');S.modalAiStyle=el.dataset.style;}

// Main generate function
async function runModalGeneration(){
  if(canvas.width<10){showToast('⚠ Create or load an image first');return;}
  if(S.modalGenerating)return;
  const model=S.selectedModel;
  if(model!=='nano_banana'&&!S.apiKeys[model]){showToast('⚠ Please enter and save your API key first');return;}
  S.modalGenerating=true;S.modalCancelToken=false;
  document.getElementById('modalGenerateBtn').disabled=true;
  document.getElementById('modalProgress').style.display='';
  document.getElementById('modalProgressModel').textContent={nano_banana:'Nano Banana · Claude claude-sonnet',gpt4o:'GPT-4o Vision · OpenAI',dalle3:'DALL·E 3 · OpenAI',stability:'Stable Diffusion · Stability AI'}[model];

  function setProgress(pct,phase){document.getElementById('modalProgressFill').style.width=pct+'%';document.getElementById('modalProgressPct').textContent=pct+'%';document.getElementById('modalProgressPhase').textContent=phase;}

  try{
    setProgress(10,'Capturing canvas…');
    const initImageBase64=canvas.toDataURL('image/jpeg',0.92).split(',')[1];
    const style=S.modalAiStyle,strength=parseInt(document.getElementById('modalAiStrength').value);
    const userPrompt=document.getElementById('modalAiPrompt').value.trim();
    await delay(400);if(S.modalCancelToken)return;

    setProgress(25,'Sending to AI model…');
    await delay(300);

    let result;
    if(model==='nano_banana'){
      result=await generateWithNanoBanana(initImageBase64,style,strength,userPrompt,setProgress);
    } else if(model==='gpt4o'){
      result=await generateWithGPT4o(initImageBase64,style,strength,userPrompt,setProgress);
    } else if(model==='dalle3'){
      result=await generateWithDalle3(initImageBase64,style,strength,userPrompt,setProgress);
    } else if(model==='stability'){
      result=await generateWithStability(initImageBase64,style,strength,userPrompt,setProgress);
    }

    if(S.modalCancelToken)return;
    setProgress(100,'✓ Complete!');
    await delay(500);
    S.aiResultImage=result;
    finishModalGeneration();
    closeAiModelModal();
    showSplitViewer(canvas.toDataURL('image/png'),result,{});
    showToast(`✦ ${model==='nano_banana'?'Nano Banana':'AI'} generation complete!`);
  } catch(err){
    if(!S.modalCancelToken){showToast('⚠ '+err.message);console.error(err);}
    resetModalProgress();
  }
}

async function generateWithNanoBanana(initImageBase64,style,strength,userPrompt,setProgress){
  setProgress(35,'Nano Banana analyzing image…');
  const stylePrompts={cinematic:'cinematic photography, dramatic lighting, film grain, anamorphic lens, shallow depth of field, professional color grade',photorealistic:'ultra photorealistic, 8K resolution, sharp focus, natural lighting, perfect exposure, hyperdetailed',
    'digital-art':'digital art, concept art, highly detailed illustration, vibrant colors, artstation trending','neon-noir':'neon noir, cyberpunk aesthetic, neon lights, dark atmosphere, moody lighting, purple and blue tones',
    'oil-painting':'oil painting, masterful brushstrokes, rich textures, impressionist technique, museum quality',anime:'anime style, manga inspired, cel-shaded, clean linework, vibrant colors, Japanese animation',
    'vintage-film':'vintage film photography, Kodak Portra, grain, light leaks, faded colors, nostalgic, analog warmth',surreal:'surrealist art, dreamlike, impossible geometry, Salvador Dali inspired, ethereal atmosphere'};
  const fullPrompt=[stylePrompts[style]||'',userPrompt,'high quality, professional result'].filter(Boolean).join(', ');
  const response=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({model:"claude-sonnet-4-20250514",max_tokens:1000,messages:[{role:"user",content:[{type:"image",source:{type:"base64",media_type:"image/jpeg",data:initImageBase64}},{type:"text",text:`You are an AI image enhancement system for LuminaEdit. Style: ${style}. Strength: ${strength}%. Prompt: ${fullPrompt}. Analyze and respond ONLY with JSON (no markdown):\n{"description":"2-3 sentence description","color_grade":{"brightness":<70-140>,"contrast":<80-180>,"saturate":<60-300>,"hue":<0-30>,"vignette":<0-60>,"temp":<-40 to 40>},"style_filter":"<none|cinematic|vivid|vintage|cool|chrome|fade>","quality_score":<1-100>,"enhancement_notes":"brief note"}`}]}]})});
  if(!response.ok)throw new Error(`Claude API error: ${response.status}`);
  setProgress(65,'Applying AI style transfer…');
  const data=await response.json();
  const rawText=data.content.map(b=>b.text||'').join('');
  let enh;try{enh=JSON.parse(rawText.replace(/```json|```/g,'').trim());}catch(e){enh={color_grade:{brightness:108,contrast:120,saturate:140,hue:5,vignette:25,temp:10},style_filter:'vivid',quality_score:85};}
  setProgress(80,'Rendering enhanced output…');
  return renderAiEnhancement(enh,style,strength);
}

async function generateWithGPT4o(initImageBase64,style,strength,userPrompt,setProgress){
  setProgress(35,'GPT-4o Vision analyzing…');
  const apiKey=S.apiKeys.gpt4o;
  const styleDesc={cinematic:'cinematic, dramatic lighting',photorealistic:'photorealistic, sharp',
    'digital-art':'digital art, vibrant','neon-noir':'neon noir, cyberpunk','oil-painting':'oil painting style',anime:'anime style','vintage-film':'vintage film',surreal:'surreal, dreamlike'}[style]||style;
  const response=await fetch('https://api.openai.com/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json','Authorization':`Bearer ${apiKey}`},body:JSON.stringify({model:'gpt-4o',max_tokens:600,messages:[{role:'user',content:[{type:'image_url',image_url:{url:`data:image/jpeg;base64,${initImageBase64}`}},{type:'text',text:`Analyze this image for enhancement. Style: ${styleDesc}. Strength: ${strength}%. User prompt: "${userPrompt||'enhance quality'}". Respond ONLY with JSON: {"brightness":<70-140>,"contrast":<80-160>,"saturate":<60-250>,"hue":<0-30>,"vignette":<0-60>,"temp":<-40 to 40>,"style_filter":"<none|vivid|vintage|cool|chrome>","quality_score":<1-100>}`}]}]})});
  if(!response.ok){const err=await response.json();throw new Error(`OpenAI: ${err.error?.message||response.status}`);}
  setProgress(65,'Applying GPT-4o enhancements…');
  const data=await response.json();
  const text=data.choices[0]?.message?.content||'{}';
  let cg;try{cg=JSON.parse(text.replace(/```json|```/g,'').trim());}catch(e){cg={brightness:110,contrast:120,saturate:130,hue:0,vignette:20,temp:5};}
  setProgress(82,'Rendering…');
  return renderAiEnhancement({color_grade:cg,style_filter:cg.style_filter||'vivid'},style,strength);
}

async function generateWithDalle3(initImageBase64,style,strength,userPrompt,setProgress){
  setProgress(35,'Preparing DALL·E 3 request…');
  const apiKey=S.apiKeys.dalle3;
  const styleDesc={cinematic:'cinematic film photography',photorealistic:'photorealistic, ultra detailed','digital-art':'digital art illustration','neon-noir':'neon noir cyberpunk',
    'oil-painting':'oil painting masterpiece',anime:'anime illustration','vintage-film':'vintage analog film photography',surreal:'surrealist dreamscape'}[style]||style;
  const prompt=`${styleDesc} style enhancement, ${userPrompt||'professional quality'}, highly detailed, ${strength>60?'dramatic reimagining':'subtle enhancement'}`;
  const response=await fetch('https://api.openai.com/v1/images/generations',{method:'POST',headers:{'Content-Type':'application/json','Authorization':`Bearer ${apiKey}`},body:JSON.stringify({model:'dall-e-3',prompt,n:1,size:'1024x1024',quality:'hd',response_format:'b64_json'})});
  if(!response.ok){const err=await response.json();throw new Error(`DALL·E 3: ${err.error?.message||response.status}`);}
  setProgress(80,'Receiving generated image…');
  const data=await response.json();
  const b64=data.data[0]?.b64_json;
  if(!b64)throw new Error('No image returned from DALL·E 3');
  setProgress(92,'Compositing…');
  // Composite the DALL·E result with original at given strength
  const dalleImg=await loadBase64Image('data:image/png;base64,'+b64);
  const tmp=document.createElement('canvas');tmp.width=canvas.width;tmp.height=canvas.height;
  const tc=tmp.getContext('2d');tc.drawImage(canvas,0,0);
  tc.globalAlpha=strength/100;tc.drawImage(dalleImg,0,0,tmp.width,tmp.height);
  return tmp.toDataURL('image/png');
}

async function generateWithStability(initImageBase64,style,strength,userPrompt,setProgress){
  setProgress(35,'Sending to Stability AI…');
  const apiKey=S.apiKeys.stability;
  const styleDesc={cinematic:'cinematic lighting dramatic',photorealistic:'photorealistic sharp detailed','digital-art':'digital art vibrant','neon-noir':'neon noir cyberpunk',
    'oil-painting':'oil painting masterpiece',anime:'anime cel shaded','vintage-film':'vintage film grain',surreal:'surreal dreamlike'}[style]||style;
  const formData=new FormData();
  const blob=base64ToBlob(initImageBase64,'image/jpeg');
  formData.append('init_image',blob,'image.jpg');formData.append('init_image_mode','IMAGE_STRENGTH');
  formData.append('image_strength',(1-strength/100).toFixed(2));
  formData.append('text_prompts[0][text]',`${styleDesc}, ${userPrompt||'high quality professional'}`);
  formData.append('text_prompts[0][weight]','1');formData.append('cfg_scale','7');formData.append('samples','1');formData.append('steps','40');
  const response=await fetch('https://api.stability.ai/v1/generation/stable-diffusion-xl-1024-v1-0/image-to-image',{method:'POST',headers:{'Accept':'application/json','Authorization':`Bearer ${apiKey}`},body:formData});
  if(!response.ok){const err=await response.json();throw new Error(`Stability AI: ${err.message||response.status}`);}
  setProgress(80,'Processing result…');
  const data=await response.json();
  const b64=data.artifacts?.[0]?.base64;if(!b64)throw new Error('No image returned from Stability AI');
  return 'data:image/png;base64,'+b64;
}

function renderAiEnhancement(enh,style,strength){
  const cg=enh.color_grade||{},br=cg.brightness||108,co=cg.contrast||115,sa=cg.saturate||130,hu=cg.hue||0,vi=cg.vignette||20,te=cg.temp||0,sf=enh.style_filter||'none';
  let enhFilter=`brightness(${br}%) contrast(${co}%) saturate(${sa}%) hue-rotate(${hu}deg)`;
  if(sf==='cinematic')enhFilter+=' contrast(110%) brightness(105%)';
  if(sf==='vivid')enhFilter+=' saturate(180%)';if(sf==='vintage')enhFilter+=' sepia(35%) contrast(90%)';
  if(sf==='cool')enhFilter+=' hue-rotate(15deg) saturate(120%)';if(sf==='chrome')enhFilter+=' saturate(0%) contrast(150%)';
  const tmp=document.createElement('canvas');tmp.width=canvas.width;tmp.height=canvas.height;
  const tc=tmp.getContext('2d');tc.filter=enhFilter;tc.drawImage(canvas,0,0);tc.filter='none';
  if(te!==0){tc.save();tc.globalCompositeOperation='multiply';if(te>0)tc.fillStyle=`rgba(255,${Math.round(200-te)},0,${Math.abs(te)/400})`;else tc.fillStyle=`rgba(0,${Math.round(200+te)},255,${Math.abs(te)/400})`;tc.fillRect(0,0,tmp.width,tmp.height);tc.restore();}
  if(vi>0){const vg=tc.createRadialGradient(tmp.width/2,tmp.height/2,tmp.width*.15,tmp.width/2,tmp.height/2,tmp.width*.85);vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,`rgba(0,0,0,${vi/100})`);tc.save();tc.globalCompositeOperation='multiply';tc.fillStyle=vg;tc.fillRect(0,0,tmp.width,tmp.height);tc.restore();}
  const enhCanvas=document.createElement('canvas');enhCanvas.width=canvas.width;enhCanvas.height=canvas.height;
  const ec=enhCanvas.getContext('2d');ec.drawImage(canvas,0,0);ec.globalAlpha=strength/100;ec.drawImage(tmp,0,0);
  return enhCanvas.toDataURL('image/png');
}

function cancelModalGeneration(){S.modalCancelToken=true;S.modalGenerating=false;resetModalProgress();showToast('Generation cancelled');}
function finishModalGeneration(){S.modalGenerating=false;resetModalProgress();}
function resetModalProgress(){S.modalGenerating=false;document.getElementById('modalGenerateBtn').disabled=false;document.getElementById('modalProgress').style.display='none';document.getElementById('modalProgressFill').style.width='0%';document.getElementById('modalProgressPct').textContent='0%';}

// Helpers
function delay(ms){return new Promise(r=>setTimeout(r,ms));}
function loadBase64Image(src){return new Promise((res,rej)=>{const img=new Image();img.onload=()=>res(img);img.onerror=rej;img.src=src;});}
function base64ToBlob(b64,mime){const bytes=atob(b64);const arr=new Uint8Array(bytes.length);for(let i=0;i<bytes.length;i++)arr[i]=bytes.charCodeAt(i);return new Blob([arr],{type:mime});}

// ══════════════════════════════════
// SPLIT VIEWER
// ══════════════════════════════════
let splitDragging=false,splitRatio=0.5;
function showSplitViewer(beforeUrl,afterUrl,meta){
  const viewer=document.getElementById('splitViewer'),wrapper=document.getElementById('splitWrapper');
  const bc=document.getElementById('splitBefore'),ac=document.getElementById('splitAfter'),div=document.getElementById('splitDivider');
  document.getElementById('canvasWrapper').style.display='none';viewer.classList.add('show');
  const W=canvas.width,H=canvas.height;
  wrapper.style.width=W+'px';wrapper.style.height=H+'px';bc.width=W;bc.height=H;ac.width=W;ac.height=H;
  const bCtx=bc.getContext('2d'),bImg=new Image();bImg.onload=()=>bCtx.drawImage(bImg,0,0);bImg.src=beforeUrl;
  const aCtx=ac.getContext('2d'),aImg=new Image();aImg.onload=()=>aCtx.drawImage(aImg,0,0);aImg.src=afterUrl;
  splitRatio=0.5;updateSplitDivider();
  const onDown=e=>{splitDragging=true;e.preventDefault();};
  const onMove=e=>{if(!splitDragging)return;const rect=wrapper.getBoundingClientRect();splitRatio=Math.max(.02,Math.min(.98,(e.clientX-rect.left)/rect.width));updateSplitDivider();};
  const onUp=()=>{splitDragging=false;};
  div.addEventListener('mousedown',onDown);document.addEventListener('mousemove',onMove);document.addEventListener('mouseup',onUp);
  viewer._cleanup=()=>{div.removeEventListener('mousedown',onDown);document.removeEventListener('mousemove',onMove);document.removeEventListener('mouseup',onUp);};
}
function updateSplitDivider(){const pct=splitRatio*100;document.getElementById('splitAfter').style.clipPath=`inset(0 ${100-pct}% 0 0)`;document.getElementById('splitDivider').style.left=pct+'%';}
function hideSplitViewer(){const v=document.getElementById('splitViewer');if(v._cleanup){v._cleanup();v._cleanup=null;}v.classList.remove('show');document.getElementById('canvasWrapper').style.display='';}
function commitAiChanges(){if(!S.aiResultImage)return;const img=new Image();img.onload=()=>{S.bgImage=img;S.bgType='image';S.bgGradient=null;redraw();saveHistory();hideSplitViewer();S.aiResultImage=null;showToast('✓ AI changes committed');};img.src=S.aiResultImage;}
function discardAiChanges(){hideSplitViewer();S.aiResultImage=null;showToast('AI changes discarded');}

// ══════════════════════════════════
// EXPORT & RESET
// ══════════════════════════════════
function exportImage(){if(canvas.width<10){showToast('⚠ Nothing to export');return;}const link=document.createElement('a');link.download='lumina-pro-v2-export.png';link.href=canvas.toDataURL('image/png');link.click();showToast('✓ Exported as PNG');}
function resetAll(){
  S.bgImage=null;S.bgType='image';S.bgGradient=null;S.layers=[];S.fxSet.clear();S.fusionFxSet.clear();
  S.adjustments={brightness:100,contrast:100,saturate:100,hue:0,blur:0,sharpen:0,vignette:0,noise:0,temp:0};
  S.history=[];S.historyIdx=-1;syncAdjUI();syncFxUI();cancelPolygon();clearBrushMask();deactivateBrush();
  canvas.width=10;canvas.height=10;
  document.getElementById('dropZone').classList.remove('hidden');document.getElementById('canvasWrapper').classList.add('hidden');
  document.getElementById('fileName').textContent='';
  document.getElementById('layersList').innerHTML='<p style="font-size:11px;color:var(--text-3);text-align:center;padding:8px;">No layers yet</p>';
  updateHistoryUI();hideSplitViewer();closeTextEdit();showToast('Canvas cleared');
}

// ══════════════════════════════════
// HELPERS
// ══════════════════════════════════
function showSpinner(l='Processing…'){document.getElementById('spinnerLabel').textContent=l;document.getElementById('spinnerOverlay').classList.remove('hidden');}
function hideSpinner(){document.getElementById('spinnerOverlay').classList.add('hidden');}
let toastTimer;
function showToast(msg,dur=3000){const t=document.getElementById('toast');t.innerHTML=msg;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),dur);}
function openAiSidebar(){}  // stub
function closeAiSidebar(){}  // stub

// ── Drag & Drop file ──
document.getElementById('mainArea').addEventListener('dragover',e=>e.preventDefault());
document.getElementById('mainArea').addEventListener('drop',e=>{e.preventDefault();const file=e.dataTransfer.files[0];if(file&&file.type.startsWith('image/'))loadImage({target:{files:[file]}});});

// ── Keyboard ──
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key==='z'){e.preventDefault();undo();}
  if((e.ctrlKey||e.metaKey)&&(e.key==='y'||(e.shiftKey&&e.key==='z'))){e.preventDefault();redo();}
  if(e.key==='Delete'&&S.activeLayerId!==null&&!S.editingLayerId)removeLayer(S.activeLayerId);
  if(e.key==='Escape'){cancelPolygon();closeTextEdit();closeAiModelModal();if(S.brushActive)deactivateBrush();}
  const l=S.layers.find(x=>x.id===S.activeLayerId);
  if(l&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)&&!S.editingLayerId&&!S.brushActive){
    e.preventDefault();const step=e.shiftKey?10:1;
    if(e.key==='ArrowLeft')l.x-=step;if(e.key==='ArrowRight')l.x+=step;
    if(e.key==='ArrowUp')l.y-=step;if(e.key==='ArrowDown')l.y+=step;
    redraw();
  }
});

// Click outside AI model modal
document.getElementById('aiModelModal').addEventListener('click',e=>{
  if(e.target===document.getElementById('aiModelModal'))closeAiModelModal();
});

// Text popup click outside
document.addEventListener('click',e=>{
  const popup=document.getElementById('textEditPopup');
  if(popup.classList.contains('show')&&!popup.contains(e.target)&&e.target!==canvas)closeTextEdit();
});

updateHistoryUI();updateGradPreview();