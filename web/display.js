// 48 kHz, 2048-point Hann window, 50% overlap. Share FFT tables across voices.
const N = 2048;
const table = fn => Float32Array.from({length:N},(_,i)=>fn(2*Math.PI*i/N));
const cosine = table(Math.cos), sine = table(Math.sin);
const windowFn = table(x=>0.5-0.5*Math.cos(x));
const reverse = new Uint16Array(N);
for (let i=1;i<N;i++) reverse[i]=(reverse[i>>1]>>1)|((i&1)*(N>>1));

function transform(input,re,im) {
  im.fill(0);
  for (let i=0;i<N;i++) re[reverse[i]]=input[i]*windowFn[i];
  for (let size=2;size<=N;size*=2) {
    const half=size/2;
    for (let base=0;base<N;base+=size) {
      for (let j=0;j<half;j++) {
        const a=base+j,b=a+half,k=j*N/size;
        const x=cosine[k]*re[b]+sine[k]*im[b];
        const y=cosine[k]*im[b]-sine[k]*re[b];
        re[b]=re[a]-x;
        im[b]=im[a]-y;
        re[a]+=x;
        im[a]+=y;
      }
    }
  }
}

const bands = 128;
// Logarithmic frequency bins from 47 Hz to 24 kHz.
const edges = Uint16Array.from({length:bands+1},(_,i)=>Math.floor(2*2**(9*i/bands)));
const palette = Array.from({length:256},(_,i)=>{
  const t=i/255;
  return 'rgb('+[19+236*t*t,36+192*t,42+130*Math.sin(t*3)].map(Math.round).join(',')+')';
});

export class VoiceDisplay {
  constructor(panel,name) {
    const box=document.createElement('section');
    box.className='monitor';
    box.innerHTML=`
      <label title="Choose how much time the scope shows from left to right. This does not change the sound.">Scope <select aria-label="${name} scope duration">
        <option>5 ms</option><option selected>10 ms</option><option>25 ms</option>
        <option>50 ms</option><option>200 ms</option></select></label>
      <canvas width="640" height="144" aria-label="${name} oscilloscope"></canvas>
      <div class="legend" title="Low frequencies are at the bottom. Brighter colors mean stronger frequencies. New audio appears on the right.">Spectrogram <small>47 Hz – 24 kHz · 4.1 s</small></div>
      <canvas width="192" height="128" aria-label="${name} spectrogram"></canvas>`;
    panel.append(box);
    this.duration=box.querySelector('select');
    const [scope,spectrum]=box.querySelectorAll('canvas');
    this.scope=scope.getContext('2d');
    this.spectrum=spectrum.getContext('2d');
    this.history=new Float32Array(14400);
    this.re=new Float32Array(N);
    this.im=new Float32Array(N);
    this.length=0;
    this.drawScope();
    this.duration.onchange=()=>this.drawScope();
  }

  push(samples,start) {
    if (start>=0) {
      this.length=0;
      this.history.fill(0);
      samples=samples.subarray(start);
      this.spectrum.clearRect(0,0,192,bands);
    }
    if (!this.length && start<0 && !samples.some(x=>x!==0)) return;
    this.history.copyWithin(0,samples.length);
    this.history.set(samples,this.history.length-samples.length);
    this.length=Math.min(this.history.length,this.length+samples.length);
    this.drawScope(start>=0);
    this.drawSpectrum();
    // Leave the last few seconds visible once the release has reached silence.
    if (this.length===this.history.length && !this.history.some(x=>x!==0)) this.length=0;
  }

  drawScope(triggered=false) {
    const g=this.scope, h=this.history;
    const count=parseInt(this.duration.value)*48;
    const first=h.length-this.length;
    let start=triggered ? first : Math.max(first,h.length-count);
    // Begin at note-on, then align successive traces on a rising zero crossing.
    for (let i=start;i>Math.max(first,start-4800);i--) {
      if (h[i-1]<0 && h[i]>=0) { start=i; break; }
    }
    g.clearRect(0,0,640,144);
    g.strokeStyle='#30474b';
    g.lineWidth=1;
    g.beginPath();
    for(let x=0;x<640;x+=80) {g.moveTo(x,0);g.lineTo(x,144);}
    for(let y=36;y<144;y+=36) {g.moveTo(0,y);g.lineTo(640,y);}
    g.stroke();
    g.beginPath();
    g.strokeStyle='#8ee3bf';
    g.lineWidth=2;
    const end=Math.min(h.length,start+count);
    for(let i=start;i<end;i++) g.lineTo((i-start)*640/count,72-h[i]*63);
    g.stroke();
  }

  drawSpectrum() {
    const g=this.spectrum;
    transform(this.history.subarray(-N),this.re,this.im);
    g.globalCompositeOperation='copy';
    g.drawImage(g.canvas,-1,0);
    g.globalCompositeOperation='source-over';
    for(let y=0;y<bands;y++) {
      let power=0;
      for(let k=edges[y];k<Math.max(edges[y]+1,edges[y+1]);k++) {
        power=Math.max(power,this.re[k]**2+this.im[k]**2);
      }
      const db=10*Math.log10(power/(N/4)**2+1e-12);
      g.fillStyle=palette[Math.max(0,Math.min(255,Math.round((db+80)*255/80)))];
      g.fillRect(191,bands-1-y,1,1);
    }
  }
}
