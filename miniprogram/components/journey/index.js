Component({
 properties:{progress:{type:Object,value:{},observer(){if(this.readyToDraw)this.draw();}}},
 lifetimes:{ready(){this.readyToDraw=true;this.draw();}},
 methods:{draw(){
  this.createSelectorQuery().select('.route-map').boundingClientRect(rect=>{
   if(!rect?.width)return;
   const ctx=wx.createCanvasContext('route',this),points=[[22,137],[64,115],[108,129],[150,94],[193,108],[230,76],[274,89],[319,54],[365,69],[408,36],[452,48],[500,20]];
   const station=this.data.progress.station||1;
   ctx.scale(rect.width/522,rect.height/184);
   ctx.translate(0,24);
   function mountain(vertices,color){
    ctx.beginPath();vertices.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
    ctx.closePath();ctx.setFillStyle(color);ctx.fill();
   }
   mountain([[0,111],[52,84],[79,92],[136,48],[162,65],[207,27],[244,53],[278,33],[302,54],[362,13],[391,39],[418,29],[464,55],[522,38],[522,160],[0,160]],'#d8e5f4');
   mountain([[0,152],[71,115],[114,111],[163,82],[199,91],[243,60],[270,68],[312,41],[339,53],[370,36],[399,47],[466,9],[491,30],[522,45],[522,160],[0,160]],'#a8bfd9');
   mountain([[0,152],[71,115],[114,111],[163,82],[154,109],[198,121],[243,60],[230,92],[271,108],[312,41],[306,76],[370,36],[358,67],[466,9],[438,56],[522,88],[522,160],[0,160]],'#8faecb');
   mountain([[415,40],[466,9],[491,30],[504,36],[481,32],[470,37],[456,26],[445,38]],'#f6faff');
   mountain([[291,56],[312,41],[339,53],[323,53],[315,58],[308,51]],'#edf5fc');
   mountain([[0,153],[58,139],[116,145],[178,132],[250,149],[320,119],[394,141],[466,108],[522,130],[522,160],[0,160]],'#c6d8e8');
   const sky=ctx.createLinearGradient(0,0,0,160);
   sky.addColorStop(0,'rgba(255,255,255,0)');sky.addColorStop(1,'rgba(243,249,255,.66)');
   mountain([[466,9],[472,23],[467,29],[483,43],[476,47],[490,64],[476,57],[462,42],[459,29],[444,43]],'#e0edfa');
   mountain([[466,9],[449,47],[430,62],[441,68],[421,92],[405,102],[423,79],[420,69],[434,55]],'#6688ac');
   mountain([[312,41],[303,69],[282,93],[293,94],[269,120],[278,99],[269,98],[290,75]],'#7899b9');
   mountain([[312,41],[323,56],[317,61],[332,76],[320,70],[309,58],[297,65]],'#dcebf9');
   ctx.setFillStyle(sky);ctx.fillRect(0,0,522,160);
   function trail(path,color,width){
    ctx.beginPath();path.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
    ctx.setStrokeStyle(color);ctx.setLineWidth(width);ctx.setLineJoin('round');ctx.stroke();
   }
   trail(points,'#eff5fc',6);
   trail(points,'#879ab3',2);
   trail(points.slice(0,station),'#255b75',4);
   points.forEach(([x,y],i)=>{
    const current=i+1===station,reached=i+1<=station;
    if(current){ctx.beginPath();ctx.arc(x,y,16,0,Math.PI*2);ctx.setFillStyle('#f5fbff');ctx.fill();}
    ctx.beginPath();ctx.arc(x,y,current?12:9,0,Math.PI*2);
    ctx.setFillStyle(current?'#193d78':reached?'#255b75':'#f4f8ff');ctx.fill();
    if(!reached){ctx.setStrokeStyle('#7b90ac');ctx.setLineWidth(1);ctx.stroke();}
    ctx.setFillStyle(reached?'#ffffff':'#354c6b');ctx.setFontSize(current?13:10);
    ctx.setTextAlign('center');ctx.setTextBaseline('middle');ctx.fillText(String(i+1),x,y);
   });
   const [x,y]=points[Math.max(0,Math.min(points.length-1,station-1))];
   const fx=x,fy=y-16;
   trail([[fx,fy],[fx,fy-23]],'#213d65',2);
   mountain([[fx,fy-23],[fx+18,fy-20],[fx+13,fy-15],[fx+18,fy-10],[fx,fy-12]],'#a53d34');
   ctx.draw();
  }).exec();
 }}});
