const release=stream=>stream?.getTracks().forEach(track=>track.stop());

export class Microphone {
  async start(send,failed) {
    this.stop();
    const token=this.token={};
    try {
      const ctx=this.ctx=new AudioContext({sampleRate:16000});
      await ctx.resume();
      if(this.token!==token)return;
      await ctx.audioWorklet.addModule('pcm.js');
      if(this.token!==token)return;
      const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true},video:false});
      if(this.token!==token)return release(stream);
      this.stream=stream;
      const lost=()=>{
        if(this.token!==token)return;
        this.stop();
        failed('Microphone muted or disconnected. Check the input device.');
      };
      const [track]=stream.getAudioTracks();
      if(!track || track.readyState==='ended' || track.muted)return lost();
      track.onended=track.onmute=lost;
      ctx.onstatechange=()=>{if(ctx.state!=='running')lost()};
      if(ctx.state!=='running')return lost();
      this.node=this.capture(stream,data=>{if(this.token===token)send(data)},lost);
      return true;
    } catch(err) {
      if(this.token!==token)return;
      this.stop();
      failed(err.name==='NotAllowedError'?'Microphone blocked. Allow microphone access in Chrome and macOS.':'Microphone unavailable. Check your input device.');
    }
  }

  capture(stream,send,lost){
    const node=new AudioWorkletNode(this.ctx,'capture',{
      numberOfOutputs:0,channelCount:1,channelCountMode:'explicit'
    });
    node.onprocessorerror=lost;
    node.port.onmessage=e=>send(e.data);
    const source=this.ctx.createMediaStreamSource(stream);
    source.connect(node);
    return {close(){
      source.disconnect();
      node.port.postMessage('stop');
      node.port.close();
    }};
  }

  // Must be called directly from a user gesture. Never acquire system audio
  // as a fallback. Unknown or broader picker results fail closed.
  async share(send,changed){
    if(!this.node || this.tab)return;
    const tab=this.tab={};
    const lost=reason=>{
      if(this.tab!==tab)return;
      this.stopTab();
      changed(false,reason);
    };
    if(!navigator.mediaDevices.getDisplayMedia)return lost('Tab sharing unavailable');
    try{
      const stream=await navigator.mediaDevices.getDisplayMedia({
        video:{displaySurface:'browser'},audio:{suppressLocalAudioPlayback:false},
        selfBrowserSurface:'exclude',surfaceSwitching:'exclude',systemAudio:'exclude',
        monitorTypeSurfaces:'exclude',windowAudio:'exclude'
      });
      if(this.tab!==tab)return release(stream);
      tab.stream=stream;
      const [video]=stream.getVideoTracks();
      const surface=video?.getSettings().displaySurface;
      // The picker requires video. Never connect it, preview it or send it.
      for(const track of stream.getVideoTracks())track.stop();
      if(surface!=='browser')return lost('Select the meeting tab');
      const [audio]=stream.getAudioTracks();
      if(!audio || audio.readyState==='ended')return lost('No tab audio. Enable Share tab audio');
      const ended=()=>lost('Tab audio lost');
      audio.onended=ended;
      audio.onmute=()=>{
        clearTimeout(tab.timer);
        tab.timer=setTimeout(ended,3000);
      };
      audio.onunmute=()=>clearTimeout(tab.timer);
      if(audio.muted)audio.onmute();
      tab.node=this.capture(new MediaStream([audio]),data=>{
        if(this.tab===tab)send(data);
      },ended);
      changed(true);
    }catch(err){
      lost(err.name==='NotAllowedError'?'Tab sharing canceled or blocked':'Tab audio unavailable');
    }
  }

  stopTab(){
    const tab=this.tab;
    this.tab=null;
    clearTimeout(tab?.timer);
    tab?.node?.close();
    release(tab?.stream);
  }

  stop() {
    this.token=null;
    this.stopTab();
    release(this.stream);
    this.node?.close();
    this.ctx?.close().catch(()=>{});
    this.ctx=this.node=this.stream=null;
  }
}
