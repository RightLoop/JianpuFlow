const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

test('after vocal playback, start at note four and restart across three rests',()=>{
  const elements={},wave={},played=[],scrolls=[];
  const noop=()=>{};
  const $=id=>elements[id]??={classList:{add:noop,remove:noop,toggle:noop},
    scrollIntoView:opts=>scrolls.push(opts.behavior),
    getBoundingClientRect:()=>({top:0,bottom:100})};
  $('data').textContent='null';
  $('mode').value='both';
  const ctx={currentTime:0,resume:noop,createPeriodicWave:()=>wave,
    createGain:()=>({connect:noop,disconnect:noop,gain:{setValueAtTime:noop,
      linearRampToValueAtTime:noop,exponentialRampToValueAtTime:noop}}),
    createOscillator:()=>({frequency:{},setPeriodicWave:w=>assert.equal(w,wave),
      connect:noop,start:t=>played.push(t),stop:noop})};
  const bar={page:0,hands:[Array(4).fill({ticks:480}),[]]};
  const env={$,ctx,window:{},document:{querySelectorAll:()=>[]},innerHeight:800,reducedMotion:()=>true,
    requestAnimationFrame:step=>step,cancelAnimationFrame:noop,fmtTime:String,
    score:{bars:[bar,bar]},page:0,barTicks:()=>1920,ticksPerSec:()=>480,
    playing:false,looping:false,pos:[0,0,3],time:1440,
    data:{length:3840,events:[1440,1920].map(t=>({t,end:t+480,key:60}))},
    select:pos=>{env.stop();env.pos=pos;env.time=0;env.clock()}};
  vm.runInNewContext(fs.readFileSync(require.resolve('../web/player.js'),'utf8'),env);
  $('play').onclick();
  assert.equal(played.length,1);
  $('loop').onclick();
  $('reset').onclick();
  assert.equal(env.looping,false);
  assert.equal($('progress').value,0);
  $('play').onclick();
  assert.equal(played.length,1);
  for(let i=1;i<=42;i++){
    ctx.currentTime=i/10;
    env.frame();
  }
  assert.ok($('progress').value>1920);
  assert.equal(played.length,3);
  assert.deepEqual(scrolls,['instant','instant','instant']);
});

test('browser shortcuts with digits leave the selected pitch alone',()=>{
  const elements={},changes=[];
  const $=id=>elements[id]??={};
  $('data').textContent='null';
  $('tuner').hidden=true;
  $('pitches').value='4';
  $('pitches').dispatchEvent=e=>{if(e.type==='change')changes.push($('pitches').value)};
  const env={$,window:{},Event,exiting:false,score:{},current:()=>({})};
  vm.runInNewContext(fs.readFileSync(require.resolve('../web/player.js'),'utf8'),env);
  const press=(key,mods={})=>env.window.onkeydown({key,target:{tagName:'BODY'},...mods});

  press('0',{ctrlKey:true});
  press('1',{metaKey:true});
  press('2',{altKey:true});
  assert.equal($('pitches').value,'4');
  assert.deepEqual(changes,[]);

  press('0');
  press('3');
  press('7',{shiftKey:true}); // Some keyboard layouts need Shift for digits.
  assert.deepEqual(changes,['0','3','7']);
});
