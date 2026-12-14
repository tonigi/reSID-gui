import {VoiceDisplay} from './display.js';
const $ = id => document.getElementById(id);
const letters = 'AWSEDFTGYHUJK';
const hex = n => n.toString(16).toUpperCase().padStart(2, '0');
const add = (parent, tag, html='', cls='') => {
  const el = document.createElement(tag);
  el.innerHTML = html;
  el.className = cls;
  parent.append(el);
  return el;
};

const hints = {
  Semitones: 'Transpose this voice by up to two octaves. 12 semitones equal one octave.',
  'Pulse width': 'Pulse only. 2048 gives a square wave. Move toward either end for a thinner pulse.',
  Attack: 'Time to rise to full level after pressing a key. Higher values take longer.',
  Decay: 'Time to fall from the peak to the sustain level. Higher values take longer.',
  Sustain: 'Level held after decay while the key stays down. 0 is silent and 15 is full level.',
  Release: 'Time to fade after you lift the key. Higher values give a longer tail.',
  Cutoff: 'Set the filter frequency for routed voices. Higher values raise it. The frequency depends on the chip.',
  Resonance: 'Emphasize frequencies near the cutoff. Higher values give a sharper peak.',
  Volume: 'Set the final level of all voices, including those that bypass the filter.',
  'Gain %': 'Scale the clip before it enters the SID. 100% is unity gain. High levels can clip.',
};

$('power').title = 'Start or suspend audio. Playing a note also starts audio.';
$('model').title = 'Choose the emulated SID chip. The 6581 and 8580 have different filter responses.';
$('mode').parentElement.title = 'Polyphonic assigns each note to a free enabled voice. Layer plays all enabled voices together. Choose a voice to play it alone.';
$('stop').title = 'Release all keys and clear all register overrides.';
$('toggle').title = 'Show or hide the SID register values and hexadecimal overrides.';
$('clear').title = 'Return every overridden byte to the synth controls.';
const lp = $('lp'), bp = $('bp'), hp = $('hp'), mute3 = $('mute3');

function slider(panel, name, max, initial, min=0) {
  const row = add(panel, 'label', name, 'row');
  row.title = hints[name];
  const input = add(row, 'input');
  Object.assign(input, {type:'range', min, max, value:initial});
  const display = add(row, 'output', initial);
  input.oninput = () => display.value = input.value;
  return () => input.valueAsNumber;
}

const voices = [1,2,3].map(i => {
  const panel = add($('voices'), 'article');
  const top = add(panel, 'div', '<label><input type="checkbox" checked> Voice 0'+i+'</label>');
  const enabled = top.querySelector('input');
  enabled.parentElement.title = 'Enable this voice for the piano and computer keyboard. Unchecking releases its note.';
  const wave = add(top, 'select');
  wave.ariaLabel = 'Voice '+i+' waveform';
  for (const w of ['Triangle','Saw','Pulse','Noise']) add(wave,'option',w);
  wave.title = 'Choose a smooth triangle, bright saw, adjustable pulse or unpitched noise.';
  wave.selectedIndex = 1;
  const source = 'Voice '+(i===1 ? 3 : i-1);
  const modulation = add(panel,'div','','modulation');
  add(modulation,'small','From '+source);
  const ring = add(modulation,'label','<input type="checkbox"> Ring Mod').firstChild;
  const sync = add(modulation,'label','<input type="checkbox"> Sync').firstChild;
  ring.parentElement.title = source+' modulates this voice’s triangle wave. Change the source pitch to vary the metallic tone.';
  sync.parentElement.title = source+' resets this oscillator’s phase. Sweep this voice’s semitones while holding a note to hear hard sync.';
  const hint = add(panel,'small','Select Triangle on this voice to hear Ring Mod.','ring-hint');
  ring.onchange = wave.onchange = () => {
    hint.hidden = !ring.checked || wave.selectedIndex===0;
  };
  hint.hidden = true;
  const pitch = slider(panel,'Semitones',24,0,-24);
  const width = slider(panel,'Pulse width',4095,2048);
  const adsr = ['Attack','Decay','Sustain','Release'].map((n,j)=>slider(panel,n,15,[2,6,10,5][j]));
  const routing = add(panel,"div","","routing");
  const route = add(routing,'label','<input type="checkbox"> Send to filter').firstChild;
  route.parentElement.title = 'Send this voice through the shared filter. Uncheck to mix it directly into the final output.';
  const octave = add(routing,'select');
  octave.ariaLabel = 'Voice '+i+' octave';
  for (let n=1;n<=6;n++) add(octave,'option','Octave '+n);
  octave.title = 'Set the starting C for this voice on both keyboards, before semitone transposition.';
  octave.selectedIndex = 3;
  const display = new VoiceDisplay(panel,'Voice '+i);
  const piano = add(panel,'section','','keys');
  piano.ariaLabel = 'Voice '+i+' piano';
  return {enabled, wave, ring, sync, pitch, width, adsr, route, octave, display, piano, buttons:[], note:60, key:null, strikes:0};
});
const cutoff = slider($('mix'),'Cutoff',2047,1200);
const resonance = slider($('mix'),'Resonance',15,3);
const volume = slider($('mix'),'Volume',15,10);

const outputDisplay = new VoiceDisplay($('output'),'Final output');
$('output').title = 'Audio sent to the speakers after filtering, mixing and volume, including voices that bypass the filter.';
const registerHints = {
  'Freq lo': 'Low 8 bits of the 16-bit oscillator frequency.',
  'Freq hi': 'High 8 bits of the 16-bit oscillator frequency.',
  'Pulse lo': 'Low 8 bits of the 12-bit pulse width.',
  'Pulse hi': 'Bits 0–3 set the upper 4 bits of pulse width.',
  Control: 'Bits 7–0 select noise, pulse, saw, triangle, test, ring modulation, sync and gate. Set gate to 1 to start the envelope.',
  'Atk/Dec': 'First hex digit sets attack, second sets decay.',
  'Sus/Rel': 'First hex digit sets sustain, second sets release.',
  'Cut lo': 'Bits 0–2 set the lowest 3 bits of filter cutoff.',
  'Cut hi': 'Upper 8 bits of filter cutoff.',
  'Res/route': 'First digit sets resonance. In the second, add 1, 2, 4 or 8 to filter voices 1, 2, 3 or external input.',
  'Mode/vol': 'First digit combines low pass (1), band pass (2), high pass (4) and mute dry voice 3 (8). Second sets volume.',
  POTX: 'Read-only X paddle input.',
  POTY: 'Read-only Y paddle input.',
  OSC3: 'Read-only upper 8 bits of the voice 3 oscillator output.',
  ENV3: 'Read-only current envelope level of voice 3.',
};
const overrides = new Map(), fields = [], reads = [];
for (let i=0; i<4; i++) {
  const group = add($('bytes'),'article');
  const names = i<3 ? ['Freq lo','Freq hi','Pulse lo','Pulse hi','Control','Atk/Dec','Sus/Rel']
    : ['Cut lo','Cut hi','Res/route','Mode/vol','POTX','POTY','OSC3','ENV3'];
  names.forEach((name,j)=>{
    const addr = i*7+j;
    const label = add(group,'label');
    label.title = registerHints[name];
    if (addr<25) {
      label.title += ' Check to override with a hex byte (00–FF). Uncheck to resume automatic updates.';
      const check = add(label,'input');
      check.type = 'checkbox';
      label.append('$'+hex(0xd400+addr)+' '+name);
      const field = add(label,'input');
      Object.assign(field,{type:'text', maxLength:2, disabled:true});
      field.ariaLabel = name+' '+hex(0xd400+addr);
      fields.push(field);
      check.onchange = () => {
        field.disabled = !check.checked;
        if (check.checked) overrides.set(addr, parseInt(field.value,16));
        else overrides.delete(addr);
        update();
      };
      field.onchange = () => {
        if (/^[0-9a-f]{1,2}$/i.test(field.value)) overrides.set(addr,parseInt(field.value,16));
        field.value = hex(overrides.get(addr));
        update();
      };
      field.onkeydown = e => { if (e.key==='Enter') field.blur(); };
    } else {
      label.append('$'+hex(0xd400+addr)+' '+name);
      reads.push(add(label,'output','–'));
    }
  });
}
$('toggle').onclick = () => $('editor').hidden = !$('editor').hidden;
function clearOverrides() {
  overrides.clear();
  for (const field of fields) {
    field.disabled = true;
    field.parentElement.firstChild.checked = false;
  }
  update();
}
$('clear').onclick = clearOverrides;

let node, context, starting;
function update() {
  const regs = [];
  let routes = $('extRoute').checked ? 8 : 0;
  voices.forEach((v,i)=>{
    const hz = 440 * 2 ** ((v.note + v.pitch() - 69)/12);
    const freq = Math.min(65535,Math.round(hz * 2**24 / 985248));
    const [a,d,s,r] = v.adsr.map(get=>get());
    const control = (16<<v.wave.selectedIndex) | (v.ring.checked ? 4 : 0)
      | (v.sync.checked ? 2 : 0) | Number(v.key!==null && v.enabled.checked);
    regs.push(freq&255,freq>>8,v.width()&255,v.width()>>8,control,a*16+d,s*16+r);
    if (v.route.checked) routes |= 1<<i;
  });
  const mode = (lp.checked ? 0x10 : 0) | (bp.checked ? 0x20 : 0)
    | (hp.checked ? 0x40 : 0) | (mute3.checked ? 0x80 : 0);
  regs.push(cutoff()&7, cutoff()>>3, resonance()*16+routes, mode | volume());
  fields.forEach((field,i)=>{
    if (overrides.has(i)) regs[i] = overrides.get(i);
    else field.value = hex(regs[i]);
  });
  $('toggle').textContent = 'Registers'+(overrides.size?' ('+overrides.size+')':'');
  node?.port.postMessage({regs, model:$('model').selectedIndex, keys:voices.map(v=>v.strikes)});
}
document.oninput = e => { if (e.target.type!=='text') update(); };
const canvas = document.querySelector('canvas'), pen = canvas.getContext('2d');
function plot(samples) {
  pen.clearRect(0,0,540,100);
  pen.strokeStyle='#8ee3bf';
  pen.lineWidth=2;
  pen.beginPath();
  samples.forEach((s,i)=>pen.lineTo(i*540/(samples.length-1),50-s*250));
  pen.stroke();
}
plot([0,0]);

async function start() {
  context ??= new AudioContext({sampleRate:48000, latencyHint:'interactive'});
  await context.resume();
  if (node) {
    $("power").textContent="Audio on";
    $("power").className="on";
    return;
  }
  const [module] = await Promise.all([
    WebAssembly.compileStreaming(fetch('sid.wasm')),
    context.audioWorklet.addModule('processor.js')
  ]);
  node = new AudioWorkletNode(context,'resid',{
    processorOptions:module,outputChannelCount:[1],channelCount:1,channelCountMode:'explicit'
  });
  node.port.onmessage = ({data})=>{
    if (data.error) return showError(data.error);
    data.values.forEach((v,i)=>reads[i].value=hex(v));
    const mix = data.block.subarray(3072);
    plot(mix.subarray(-128));
    outputDisplay.push(mix,-1);
    voices.forEach((v,i)=>v.display.push(data.block.subarray(i*1024,(i+1)*1024),data.starts[i]));
  };
  node.onprocessorerror = ()=>showError('Audio processor failed. Reload to restart.');
  update();
  node.connect(context.destination);
  $('power').textContent='Audio on';
  $('power').className='on';
}
function showError(message) { $('error').textContent=message; }
function enable() {
  if (!starting) starting = start().catch(e=>showError(e.message)).finally(()=>starting=null);
  return starting;
}
$('power').onclick = ()=>{
  if (context?.state==='running' && node) {
    stopExternal();
    silence();
    context.suspend();
    $('power').textContent='Enable audio';
    $('power').className='';
  } else {
    enable();
    if (node) {
      $('power').textContent='Audio on';
      $('power').className='on';
    }
  }
};
const shiftKeys = new Set();
function silence() {
  voices.forEach(v=>setKey(v,null));
  update();
}
$('mode').onchange = silence;
$('stop').onclick = ()=>{ stopExternal(); silence(); clearOverrides(); };
window.onblur = ()=>{
  shiftKeys.clear();
  silence();
};

function setKey(voice, key, index) {
  voice.sustained = false;
  voice.key = key;
  if (key !== null) {
    voice.index = index;
    voice.note = 24 + 12 * voice.octave.selectedIndex + index;
  }
  voice.buttons.forEach((button,i)=>button.classList.toggle('active',key !== null && i === index));
}

function release(key) {
  for (const voice of voices) {
    if (voice.key !== key) continue;
    if (shiftKeys.size) voice.sustained = true;
    else setKey(voice,null);
  }
  update();
}

voices.forEach(voice=>{
  let whites = 0;
  'C C# D D# E F F# G G# A A# B C'.split(' ').forEach((note,i)=>{
    const button = add(voice.piano,'button',note+'<code>'+letters[i]+'</code>');
    voice.buttons.push(button);
    if (note.endsWith('#')) {
      button.className = 'black';
      button.style.left = whites*12.5+'%';
    } else whites++;
    button.onpointerdown = e=>{
      if (e.button !== 0 || !voice.enabled.checked) return;
      button.setPointerCapture(e.pointerId);
      enable();
      voice.strikes++;
      setKey(voice,e.pointerId,i);
      update();
    };
    button.onlostpointercapture = e=>release(e.pointerId);
  });
  voice.enabled.onchange = ()=>{
    setKey(voice,null);
    voice.buttons.forEach(button=>button.disabled=!voice.enabled.checked);
    update();
  };
  voice.octave.onchange = ()=>{
    if (voice.key !== null) voice.note = 24 + 12 * voice.octave.selectedIndex + voice.index;
    update();
  };
});

document.onkeydown = e=>{
  if (e.key==='Shift') {
    shiftKeys.add(e.code);
    return;
  }
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target.type==='text') return;
  const i = letters.indexOf(e.key.toUpperCase());
  if (i<0) return;
  e.preventDefault();
  enable();
  const mode = $('mode').selectedIndex;
  let targets = voices.filter(v=>v.enabled.checked);
  if (mode===0) {
    const target = targets.find(v=>v.key===e.code)
      ?? targets.find(v=>v.key===null)
      ?? targets.find(v=>v.sustained);
    targets = target ? [target] : [];
  }
  if (mode>=2) targets = targets.filter(v=>v===voices[mode-2]);
  for (const voice of targets) {
    voice.strikes++;
    setKey(voice,e.code,i);
  }
  update();
};
document.onkeyup = e=>{
  if (e.key==='Shift') {
    shiftKeys.delete(e.code);
    if (!shiftKeys.size) {
      for (const voice of voices) {
        if (voice.sustained) setKey(voice,null);
      }
      update();
    }
    return;
  }
  if (voices.some(v=>v.key===e.code)) release(e.code);
};
update();

// Keep one decoded clip in memory. Only playback connects to EXT IN.
const record = $('record'), play = $('play'), load = $('load'), status = $('clip');
const gain = slider($('external'),'Gain %',200,100);
let clip, player, recorder, pending = false;
function controls() {
  record.disabled = pending;
  record.textContent = recorder ? 'Stop recording' : 'Record';
  record.classList.toggle('on',!!recorder);
  load.disabled = pending || !!recorder;
  play.disabled = pending || !!recorder || !clip;
  play.textContent = player ? 'Stop' : 'Play';
}
function stopPlayback() {
  if (!player) return;
  player.source.onended = null;
  player.source.stop();
  player.level.disconnect();
  player = null;
  controls();
}
function stopExternal() {
  stopPlayback();
  if (recorder?.state==='recording') {
    recorder.stop();
    recorder.stream.getTracks().forEach(track=>track.stop());
    pending = true;
    controls();
  }
}
async function decode(blob,name) {
  pending = true;
  controls();
  status.textContent = 'Decoding…';
  try {
    context ??= new AudioContext({sampleRate:48000, latencyHint:'interactive'});
    clip = await context.decodeAudioData(await blob.arrayBuffer());
    status.textContent = name+' · '+clip.duration.toFixed(2)+' s';
  } catch {
    status.textContent = 'Could not decode audio.'+(clip ? ' Previous clip kept.' : '');
  } finally {
    pending = false;
    controls();
  }
}
load.onclick = ()=>$('wav').click();
$('wav').onchange = e=>{
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = '';
  stopPlayback();
  decode(file,file.name);
};
record.onclick = async ()=>{
  if (recorder) return stopExternal();
  stopPlayback();
  pending = true;
  controls();
  status.textContent = 'Waiting for microphone permission…';
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({audio:true});
    const chunks = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = e=>chunks.push(e.data);
    recorder.onstop = ()=>{
      stream.getTracks().forEach(track=>track.stop());
      recorder = null;
      decode(new Blob(chunks,{type:chunks[0]?.type}),'Recording');
    };
    recorder.start();
    status.textContent = 'Recording microphone · Stop recording to listen';
  } catch (error) {
    stream?.getTracks().forEach(track=>track.stop());
    recorder = null;
    status.textContent = 'Microphone unavailable. Check permission and use HTTPS or localhost. '+error.message;
  } finally {
    pending = false;
    controls();
  }
};
play.onclick = async ()=>{
  if (player) return stopPlayback();
  pending = true;
  controls();
  await enable();
  pending = false;
  if (node) {
    const source = context.createBufferSource(), level = context.createGain();
    source.buffer = clip;
    source.loop = $('loop').checked;
    level.gain.value = gain()/100;
    source.connect(level).connect(node);
    player = {source,level};
    source.onended = stopPlayback;
    source.start();
  }
  controls();
};
$('loop').onchange = ()=>{ if (player) player.source.loop = $('loop').checked; };
$('external').oninput = ()=>{ if (player) player.level.gain.value = gain()/100; };
window.addEventListener('pagehide',stopExternal);
