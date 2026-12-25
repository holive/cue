class Capture extends AudioWorkletProcessor {
  constructor(){
    super();
    this.port.onmessage=()=>{this.stopped=true};
  }
  frame = new Int16Array(1600);
  offset = 0;
  process(inputs) {
    if(this.stopped)return false;
    for (const value of inputs[0][0] || []) {
      this.frame[this.offset++] = Math.max(-1,Math.min(1,value))*32767;
      if(this.offset===1600) {
        this.port.postMessage(this.frame.buffer);
        this.frame=new Int16Array(1600);
        this.offset=0;
      }
    }
    return true;
  }
}
registerProcessor('capture',Capture);
