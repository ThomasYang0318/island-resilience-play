/* Pointer-driven card objects. A drop selects a target; only confirmation spends resources. */
(function(root) {
  'use strict';
  class CardDragController {
    constructor({document,scope,canDrag,legalZones,onDrop,onReject}) {
      Object.assign(this,{document,scope,canDrag,legalZones,onDrop,onReject});
      this.active=null; this.suppressUntil=0; this.listeners=[];
      this.listen(scope,'pointerdown',e=>this.down(e));
      this.listen(document,'pointermove',e=>this.move(e),{passive:false});
      this.listen(document,'pointerup',e=>this.up(e));
      this.listen(document,'pointercancel',()=>this.cancel());
      this.listen(scope,'lostpointercapture',e=>{if(this.active?.pointer===e.pointerId)this.cancel();},true);
      this.listen(document,'keydown',e=>{if(e.key==='Escape'&&this.active){e.preventDefault();this.cancel();}});
      this.listen(document,'visibilitychange',()=>{if(document.hidden)this.cancel();});
      if(document.defaultView){this.listen(document.defaultView,'blur',()=>this.cancel());this.listen(document.defaultView,'resize',()=>this.cancel());}
      this.listen(scope,'click',e=>{if(e.target.closest?.('.v8-card-knowledge'))return;if(Date.now()<this.suppressUntil&&e.detail!==0){e.preventDefault();e.stopImmediatePropagation();}},true);
      this.listen(scope,'dragstart',e=>{if(e.target.closest?.('.v5-card'))e.preventDefault();});
    }
    listen(target,type,fn,options=false){target.addEventListener(type,fn,options);this.listeners.push(()=>target.removeEventListener(type,fn,options));}
    down(e){
      if(this.active||e.isPrimary===false||(e.button!=null&&e.button!==0))return;
      if(e.target.closest?.('.v8-card-knowledge'))return;
      const card=e.target.closest?.('.v5-card[data-project]');
      if(!card||!this.scope.contains(card)||card.disabled)return;
      const id=card.dataset.project;
      this.active={id,card,pointer:e.pointerId,x:e.clientX,y:e.clientY,started:false};
      // Capture while the pointer is down, before it can move off the small card.
      // CSS touch-action:none on the card prevents the browser claiming its drag as a pan.
      // Do not preventDefault here: a stationary touch must still produce a normal click.
      try{card.setPointerCapture(e.pointerId);}catch{/* Document listeners still support environments without capture. */}
    }
    move(e){
      const a=this.active;if(!a||a.pointer!==e.pointerId)return;
      const dx=e.clientX-a.x,dy=e.clientY-a.y;
      if(!a.started){
        if(Math.hypot(dx,dy)<9)return;
        const reason=this.canDrag(a.id);
        if(reason){this.suppressUntil=Date.now()+450;this.cancel();this.onReject?.(reason);return;}
        a.started=true;this.suppressUntil=Date.now()+450;
        const rect=a.card.getBoundingClientRect();
        a.ghost=a.card.cloneNode(true);a.ghost.removeAttribute('id');a.ghost.removeAttribute('tabindex');a.ghost.setAttribute('aria-hidden','true');
        a.ghost.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
        a.ghost.classList.add('card-drag-ghost');a.ghost.disabled=true;
        Object.assign(a.ghost.style,{position:'fixed',left:'0',top:'0',width:Math.min(110,rect.width)+'px',height:Math.min(110,rect.width)*88/63+'px',pointerEvents:'none',zIndex:'10000',margin:'0'});
        this.document.body.append(a.ghost);this.document.body.classList.add('card-drag-active');a.card.classList.add('is-dragging');
        a.allowed=new Set(this.legalZones(a.id));
        this.scope.querySelectorAll('.map-slot').forEach(n=>{n.classList.toggle('legal',a.allowed.has(n.dataset.zone));n.classList.toggle('blocked',!a.allowed.has(n.dataset.zone));});
      }
      e.preventDefault();
      a.ghost.style.transform='translate('+(e.clientX-40)+'px,'+(e.clientY-105)+'px) rotate(-4deg)';
      a.target=this.document.elementFromPoint(e.clientX,e.clientY)?.closest?.('.map-slot');
      this.scope.querySelectorAll('.map-slot').forEach(n=>n.classList.toggle('drag-target',n===a.target&&a.allowed.has(n.dataset.zone)));
    }
    up(e){
      const a=this.active;if(!a||a.pointer!==e.pointerId)return;
      if(!a.started){this.cancel();return;}
      // Hit test again on release: do not trust a stale hover target.
      const target=this.document.elementFromPoint(e.clientX,e.clientY)?.closest?.('.map-slot');
      const zone=target?.dataset.zone;
      const valid=zone&&a.allowed.has(zone)&&this.legalZones(a.id).includes(zone)&&!this.canDrag(a.id);
      this.suppressUntil=Date.now()+450;this.cancel();
      if(valid)this.onDrop(a.id,zone);else this.onReject?.('已收回手牌，沒有消耗資源');
    }
    cancel(){
      const a=this.active;this.active=null;
      if(!a)return;
      if(a.started)this.suppressUntil=Date.now()+450;
      try{if(a.card.hasPointerCapture?.(a.pointer))a.card.releasePointerCapture(a.pointer);}catch{}
      a.ghost?.remove();a.card.classList.remove('is-dragging');this.document.body.classList.remove('card-drag-active');
      if(a.started)this.scope.querySelectorAll('.map-slot').forEach(n=>n.classList.remove('legal','blocked','drag-target'));
    }
    destroy(){this.cancel();this.listeners.forEach(fn=>fn());this.listeners=[];}
  }
  root.ISLAND_CARD_DRAG={CardDragController};
})(typeof window!=='undefined'?window:globalThis);
