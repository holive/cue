// Time comes from the active intervals, independent of browser timer frequency.
export class SessionClock {
  elapsedMs=0;
  startedAt=null;

  resume(now=performance.now()){
    this.startedAt ??= now;
  }

  pause(now=performance.now()){
    if(this.startedAt===null)return;
    this.elapsedMs+=now-this.startedAt;
    this.startedAt=null;
  }

  seconds(now=performance.now()){
    return (this.elapsedMs+(this.startedAt===null?0:now-this.startedAt))/1000;
  }
}
