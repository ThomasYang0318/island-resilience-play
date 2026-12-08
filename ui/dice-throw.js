(function (root) {
  'use strict';
  // Faces are opposite pairs 1/6, 2/5, 3/4. These rotations bring each face front.
  const FACE_ROTATIONS = Object.freeze({1:[0,0],2:[0,-90],3:[-90,0],4:[90,0],5:[0,90],6:[0,180]});
  const PIPS = Object.freeze({1:[5],2:[1,9],3:[1,5,9],4:[1,3,7,9],5:[1,3,5,7,9],6:[1,3,4,6,7,9]});
  const clamp = (n,min,max) => Math.max(min,Math.min(max,n));
  class ThrowGate {
    constructor() { this.state='ready'; this.pointer=null; }
    grab(id) { if(this.state!=='ready') return false; this.pointer=id;this.state='held';return true; }
    cancel() { if(this.state!=='held') return false;this.pointer=null;this.state='ready';return true; }
    submit() { if(!['ready','held'].includes(this.state)) return false;this.pointer=null;this.state='throwing';return true; }
    settle(face) { if(this.state!=='throwing'||!FACE_ROTATIONS[face]) throw new Error('骰子結果無效，請重新同步遊戲。');this.state='settled';return Number(face); }
  }
  class DiceThrowController {
    constructor({document:doc=root.document,audio=root.ISLAND_AUDIO}={}) { this.doc=doc;this.audio=audio;this.active=null; }
    start({round=1,eventName='本輪危機',severityOptions=[],onThrow}) {
      if(this.active) return this.active.promise;
      const doc=this.doc, gate=new ThrowGate(), prior=doc.activeElement;
      const el=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};
      const overlay=el('div','dice-throw-overlay'), panel=el('section','dice-throw-panel');
      panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-labelledby','dice-throw-title');
      const title=el('h2','','第 '+round+' 輪 · 輪到你擲骰');title.id='dice-throw-title';
      const purpose=el('p','dice-throw-purpose',eventName+' · 擲骰決定強度');
      const outcomes=el('div','dice-throw-outcomes');outcomes.setAttribute('aria-label','骰子結果與影響');
      const options=[{faces:'1–2',label:'輕微'},{faces:'3–4',label:'一般'},{faces:'5–6',label:'嚴重'}].map((fallback,index)=>({...fallback,...severityOptions[index]}));
      options.forEach((option,index)=>{ const item=el('div','dice-throw-outcome severity-'+index);item.append(el('strong','',option.faces+' · '+option.label));if(option.effect)item.append(el('small','',option.effect));outcomes.append(item); });
      const instruction=el('p','dice-throw-instruction','按住骰子，拉動後放開');
      const tray=el('div','dice-throw-tray'), shadow=el('span','dice-throw-shadow'), mover=el('div','dice-throw-mover');
      const die=el('button','dice-throw-grip');die.type='button';die.setAttribute('aria-label','拖動後放開骰子，或按 Enter 擲骰');
      const cube=el('span','dice-throw-cube');cube.setAttribute('aria-hidden','true');
      for(let face=1;face<=6;face++){const side=el('span','dice-throw-face dice-side-'+face);for(let i=1;i<=9;i++){const pip=el('i',PIPS[face].includes(i)?'dice-pip':'dice-empty');side.append(pip);}cube.append(side);}
      die.append(cube);mover.append(die);tray.append(shadow,mover);
      const status=el('p','dice-throw-status','危機已公開，輪末依骰出的強度結算。');status.setAttribute('role','status');
      const actions=el('div','dice-throw-actions'),cancel=el('button','secondary','返回'),submit=el('button','primary','擲骰');
      cancel.type=submit.type='button';actions.append(cancel,submit);panel.append(title,purpose,outcomes,instruction,tray,status,actions);overlay.append(panel);
      const active={gate,overlay,panel,die,cube,mover,shadow,status,instruction,submit,cancel,timers:new Map(),animations:[],listeners:[],prior,grip:null,done:false};
      active.promise=new Promise((resolve,reject)=>{active.resolve=resolve;active.reject=reject;});this.active=active;
      const listen=(node,type,fn,opts)=>{node.addEventListener(type,fn,opts);active.listeners.push(()=>node.removeEventListener(type,fn,opts));};
      const release=()=>{if(active.grip){const id=active.grip.id;active.grip=null;try{die.releasePointerCapture(id);}catch{}}};
      const reset=()=>{release();gate.cancel();mover.style.transform='';cube.style.transform='';overlay.classList.remove('is-held');instruction.textContent='按住骰子，拉動後放開';};
      const throwNow=async(event)=>{
        if(!gate.submit())return;
        const grip=active.grip;release();overlay.classList.remove('is-held');overlay.classList.add('is-throwing');
        submit.disabled=cancel.disabled=die.disabled=true;instruction.textContent='骰子已拋出';status.textContent='正在確認本輪結果…';
        void this.audio?.unlock(event);
        const reduce=!!root.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        const pending=!reduce?this.animate(active,cube,[{transform:'rotateX(-25deg) rotateY(25deg)'},{transform:'rotateX(335deg) rotateY(565deg)'}],{duration:700,iterations:Infinity}):null;
        try {
          const face=gate.settle(await onThrow());
          if(this.active!==active||active.done)return;
          pending?.cancel();overlay.classList.remove('is-throwing');overlay.classList.add('is-landing');
          const [rx,ry]=FACE_ROTATIONS[face],duration=reduce?180:1150;
          const end=`rotateX(${rx+720}deg) rotateY(${ry+1080}deg)`;
          mover.style.transform='';cube.style.transform=end;
          if(!reduce){
            const dx=clamp(grip?.dx||0,-70,70),dy=clamp(grip?.dy||30,-45,65);
            this.animate(active,mover,[{transform:`translate(${dx}px,${dy}px)`,offset:0},{transform:'translate(-30px,-64px)',offset:.27},{transform:'translate(20px,14px)',offset:.52},{transform:'translate(10px,-28px)',offset:.63},{transform:'translate(-5px,14px)',offset:.74},{transform:'translate(0,-9px)',offset:.82},{transform:'translate(0,14px)',offset:.9},{transform:'translate(0,0)',offset:1}],{duration,easing:'linear'});
            this.animate(active,cube,[{transform:'rotateX(-25deg) rotateY(25deg)',offset:0},{transform:`rotateX(${rx+540}deg) rotateY(${ry+900}deg)`,offset:.52},{transform:end,offset:1}],{duration,easing:'ease-out'});
            this.animate(active,shadow,[{transform:'scale(.85)',opacity:.28},{transform:'scale(.55)',opacity:.12,offset:.27},{transform:'scale(1.2)',opacity:.5,offset:.52},{transform:'scale(.8)',opacity:.2,offset:.63},{transform:'scale(1.15)',opacity:.45,offset:.74},{transform:'scale(.95)',opacity:.26,offset:.82},{transform:'scale(1.08)',opacity:.4,offset:.9},{transform:'scale(1)',opacity:.32}],{duration});
          }
          [reduce?0:.52,...(reduce?[]:[.74,.9])].forEach((fraction,i)=>this.later(active,()=>this.audio?.play(i===0?'diceImpact':i===1?'diceBounce':'diceSettle'),duration*fraction));
          await this.delay(active,duration);
          if(this.active!==active||active.done)return;
          const severity=options[Math.floor((face-1)/2)];
          status.textContent='骰出 '+face+' 點 · '+eventName+'：'+severity.label+(severity.effect?'，'+severity.effect:'');die.setAttribute('aria-label','骰出 '+face+' 點，'+severity.label);instruction.textContent='危機強度已確定，輪末結算';
          await this.delay(active,420);
          this.finish(active,face);
        }catch(error){if(this.active===active&&!active.done)this.finish(active,null,error);}
      };
      listen(die,'pointerdown',e=>{if(e.button!==0||!gate.grab(e.pointerId))return;e.preventDefault();active.grip={id:e.pointerId,x:e.clientX,y:e.clientY,dx:0,dy:0};try{die.setPointerCapture(e.pointerId);}catch{}overlay.classList.add('is-held');instruction.textContent='放開就會拋出';void this.audio?.unlock(e);});
      listen(die,'pointermove',e=>{const g=active.grip;if(!g||g.id!==e.pointerId)return;g.dx=e.clientX-g.x;g.dy=e.clientY-g.y;mover.style.transform=`translate(${clamp(g.dx,-70,70)}px,${clamp(g.dy,-45,65)}px)`;cube.style.transform=`rotateX(${-25-clamp(g.dy,-45,65)/3}deg) rotateY(${25+clamp(g.dx,-70,70)/3}deg)`;});
      listen(die,'pointerup',e=>{if(active.grip?.id===e.pointerId){e.preventDefault();void throwNow(e);}});
      listen(die,'pointercancel',reset);listen(die,'lostpointercapture',()=>{if(gate.state==='held')reset();});
      listen(die,'click',e=>{if(e.detail===0)void throwNow(e);});listen(submit,'click',throwNow);
      listen(cancel,'click',()=>this.finish(active,null));
      listen(doc,'keydown',e=>{
        if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(gate.state==='held')reset();else if(gate.state==='ready')this.finish(active,null);}
        if(e.key==='Tab'){const controls=[die,cancel,submit].filter(n=>!n.disabled);if(!controls.length){e.preventDefault();return;}const index=controls.indexOf(doc.activeElement),next=e.shiftKey?index-1:index+1;if(index<0||next<0||next>=controls.length){e.preventDefault();controls[(next+controls.length)%controls.length].focus();}}
      },true);
      listen(doc,'visibilitychange',()=>{if(doc.hidden&&gate.state==='held')reset();});
      // Make only the game's direct content inert; the overlay remains independently usable.
      active.inert=[...doc.body.children].filter(n=>!['SCRIPT','STYLE','LINK'].includes(n.tagName)).map(n=>[n,n.inert]);active.inert.forEach(([n])=>{n.inert=true;});
      doc.body.append(overlay);die.focus({preventScroll:true});return active.promise;
    }
    animate(active,node,frames,options){if(!node.animate)return null;const animation=node.animate(frames,options);active.animations.push(animation);return animation;}
    later(active,fn,ms){const id=setTimeout(()=>{active.timers.delete(id);if(!active.done)fn();},ms);active.timers.set(id,null);return id;}
    delay(active,ms){return new Promise(resolve=>{const id=this.later(active,resolve,ms);active.timers.set(id,resolve);});}
    finish(active,value,error){if(active.done)return;active.done=true;active.timers.forEach((resolve,id)=>{clearTimeout(id);resolve?.();});active.timers.clear();active.animations.forEach(a=>a.cancel());active.listeners.forEach(remove=>remove());active.inert?.forEach(([n,was])=>{n.inert=was;});active.overlay.remove();if(this.active===active)this.active=null;if(active.prior?.isConnected)active.prior.focus({preventScroll:true});error?active.reject(error):active.resolve(value);}
    destroy(){if(this.active)this.finish(this.active,null);}
  }
  root.ISLAND_DICE=Object.freeze({DiceThrowController,ThrowGate,FACE_ROTATIONS,PIPS});
})(typeof window!=='undefined'?window:globalThis);
