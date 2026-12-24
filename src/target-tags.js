// Reserve screen space around priority contacts first, then place remaining
// labels in the nearest clear lane. The bracket stays on the real target.
export function targetTags(ctx,w,h,short) {
  const sz=short?10:13;
  const labels=[],boxes=[],pending=[];
  const gap=sz+6;
  function mark(x,y,r,title,color,selected,caption='',accent=color) {
    boxes.push({x,y,w:r*2+4,h:r*2+4});
    pending.push({x,y,r,title,color,selected,caption,accent});
  }
  const intersects=(a,b)=>Math.abs(a.x-b.x)*2<a.w+b.w+4 && Math.abs(a.y-b.y)*2<a.h+b.h+3;
  function flush() {
    ctx.save();
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='bold '+sz+'px Consolas,monospace';
    const low=short?112:121,high=h-(short?32:90);
    for(const t of pending.sort((a,b)=>Number(b.selected)-Number(a.selected))){
      const {x,y,r,title,caption,color,accent,selected}=t;
      const width=ctx.measureText(title).width+13;
      const pad=width/2+5;
      const label={x,y,w:width,h:gap};
      const range=Math.max(r+gap*.5+6,short?18:23);
      // Try the shortest offset first. Expand sideways for stacked contacts.
      let found=false;
      for(const [dx,dy] of [[0,-range],[-r-pad,-range],[r+pad,-range],
        [-r-pad,0],[r+pad,0],[0,-range-gap-4],[0,range],[-r-pad,range],[r+pad,range]]){
        label.x=Math.min(w-pad,Math.max(pad,x+dx));
        label.y=Math.min(high,Math.max(low,y+dy));
        if(boxes.some(b=>intersects(label,b))||labels.some(b=>intersects(label,b)))continue;
        found=true;break;
      }
      if(!found&&!selected)continue;
      const cx=label.x,cy=label.y;
      labels.push(label);
      if(Math.abs(cx-x)>3||Math.abs(cy-y)>range+3){
        const angle=Math.atan2(cy-y,cx-x);
        ctx.strokeStyle=color;ctx.lineWidth=1;
        ctx.beginPath();ctx.moveTo(x+r*Math.cos(angle),y+r*Math.sin(angle));ctx.lineTo(cx,cy);ctx.stroke();
      }
      const tag=(str,bx,by,fg,bg,size)=>{
        ctx.fillStyle=bg;ctx.fillRect(bx-size*.5,by-gap*.5,size,gap);
        ctx.fillStyle=fg;ctx.fillText(str,bx,by+.7);
      };
      tag(title,cx,cy,selected?'#fff6ea':color,selected?'#200e19ed':'#06121cd9',width);
      if(selected&&caption){
        const half=ctx.measureText(caption).width/2+6;
        const cx2=Math.min(w-half-3,Math.max(half+3,x)),cy2=y+range+4;
        const cap={x:cx2,y:cy2,w:half*2,h:gap};
        if(cy2>low&&cy2<high&&!labels.some(b=>intersects(cap,b))){
          tag(caption,cx2,cy2,'#130c14',accent,cap.w);
          labels.push(cap);
        }
      }
    }
    ctx.restore();
  }
  return {mark,flush};
}
