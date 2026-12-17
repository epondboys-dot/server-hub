'use strict';
require('./isolate-home');
// The knowledge base learns which local models Jarvis uses from its settings (Dec 17 probe: `ask` named an old model).
const test=require('node:test'),assert=require('node:assert/strict');
const kb=require('../knowledge');
test('models passage follows the settings and the same fallbacks as the callers',()=>{
  kb.configure({OLLAMA_MODEL:'fast:1',OLLAMA_AGENT_MODEL:'brain:2',OLLAMA_VISION_MODEL:'',KB_EMBED_MODEL:'nomic-embed-text'});
  const [m]=kb.modelsMaterial();
  assert.equal(m.project,'server-hub');
  assert.match(m.text,/^## Local models in use now/);
  assert.match(m.text,/Main brain[^\n]*: brain:2/);
  assert.match(m.text,/Fast helper[^\n]*: fast:1/);
  assert.match(m.text,/Reviewer[^\n]*: brain:2/);
  assert.match(m.text,/Eyes[^\n]*: fast:1/);
  assert.match(m.text,/embeddings: nomic-embed-text/);
});
test('settings that are not model names never reach the passage',()=>{
  kb.configure({OLLAMA_AGENT_MODEL:'brain:2',DISCORD_TOKEN:'never-in-knowledge',OLLAMA_URL:'http://127.0.0.1:11434'});
  assert.doesNotMatch(JSON.stringify(kb.modelsMaterial()),/never-in-knowledge|11434/);
});
