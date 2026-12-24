import test from 'node:test';
import assert from 'node:assert/strict';
import { SessionClock } from '../public/clock.js';

test('elapsed time is independent of repaints and includes delayed replay ticks',()=>{
  const clock=new SessionClock();
  assert.equal(clock.seconds(5000),0);
  clock.resume(5000);
  assert.equal(clock.seconds(5150),0.15);
  assert.equal(clock.seconds(53000),48);
  assert.equal(clock.seconds(109000),104);
  assert.equal(clock.seconds(125000),120);
});

test('pause excludes inactive time even with duplicate acknowledgements',()=>{
  const clock=new SessionClock();
  clock.resume(0);
  clock.pause(2300);
  clock.pause(2700);
  assert.equal(clock.seconds(60000),2.3);
  clock.resume(60000);
  clock.resume(60100);
  assert.equal(clock.seconds(60700),3);
  clock.pause(60900);
  assert.equal(clock.seconds(75000),3.2);
});
