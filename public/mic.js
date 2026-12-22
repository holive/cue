export class Microphone {
  async start(send, failed) {
    const token = this.token = {};
    try {
      const ctx = this.ctx = new AudioContext({sampleRate:16000});
      await ctx.resume();
      if(this.token!==token) return;
      await ctx.audioWorklet.addModule('pcm.js');
      if(this.token!==token) return;
      const stream = await navigator.mediaDevices.getUserMedia({audio:{channelCount:1},video:false});
      if(this.token!==token) {
        stream.getTracks().forEach(t=>t.stop());
        return;
      }
      this.stream = stream;
      stream.getAudioTracks()[0].onended=()=>{
        if(this.token===token) failed('Microphone disconnected.');
      };
      const node = new AudioWorkletNode(ctx,'capture',{numberOfOutputs:0});
      node.port.onmessage=e=>{if(this.token===token) send(e.data)};
      ctx.createMediaStreamSource(stream).connect(node);
      this.node=node;
      return true;
    } catch(err) {
      if(this.token!==token) return;
      this.stop();
      failed(err.name==='NotAllowedError'?'Microphone blocked. Allow microphone access in Chrome and macOS.':'Microphone unavailable. Check your input device.');
    }
  }
  stop() {
    this.token=null;
    this.stream?.getTracks().forEach(t=>t.stop());
    this.node?.port.close();
    this.ctx?.close().catch(()=>{});
    this.ctx=this.node=this.stream=null;
  }
}
