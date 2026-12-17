require('./isolate-home');
const test=require('node:test');
const assert=require('node:assert');
const {entities,clean}=require('../gmail.js');
test('mail snippets decode HTML entities',()=>{
  assert.equal(entities('OpenRouter&#39;s State &amp; &quot;AI&quot; &#x2014; ok'),'OpenRouter\'s State & "AI" \u2014 ok');
  assert.equal(entities('&bogus; stays'),'&bogus; stays');
  assert.ok(clean('OpenRouter&#39;s report').includes("OpenRouter's"));
  assert.ok(!clean('&lt;script&gt;').includes('<'));
});
