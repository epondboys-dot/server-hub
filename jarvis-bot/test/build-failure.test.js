require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const {buildFailure}=require('../build-failure');
test('Sixes build keeps compiler error and log path despite trailing notes and SSH warnings',()=>{
  const header='BUILD FAILED after 1 min. Log: build.log';
  const error='Test.cpp(42): error C2248: protected member';
  const output=[header,error,error,'note: see declaration '.repeat(90),'Result: Failed'].join('\n');
  assert.equal(buildFailure(output,'SSH warning'),header+'\n'+error);
  assert.equal(buildFailure('','could not reach host'),null);
});
