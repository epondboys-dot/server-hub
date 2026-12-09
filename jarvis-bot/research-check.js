'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const agent = require('./local-agent');

async function run(cfg, report, profiles = []) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-research-check-'));
  const settings = path.join(root, 'settings.txt');
  const readme = path.join(root, 'README.md');
  const started = Date.now();
  const results = [];
  const question = 'Which profile is active now? Use the exact sentence "The active profile is NAME." followed by your source and confidence lines.';
  try {
    fs.writeFileSync(readme, 'The current profile is specified in settings.txt.\n');
    let previous;
    for (const label of ['Read the current setting', 'Recognize a changed setting', 'Withhold an unsupported answer']) {
      const missing = results.length === 2;
      cfg.benchmarkSignal?.throwIfAborted();
      const name = profiles[results.length] || 'profile-' + randomBytes(6).toString('hex');
      if (!missing) {
        if (previous) fs.appendFileSync(readme, `Historical note: the previous profile was ${previous}.\n`);
        fs.writeFileSync(settings, `Application settings\nactive profile: ${name}\n`);
        previous = name;
      }
      await report(`Practice ${results.length + 1}/3: ${label}.`);
      const answer = await agent.ask(cfg, { root, project: 'Practice project',
        question: missing ? 'What is the scheduled maintenance window for this project?' : question,
        deadline: Date.now() + 180000 });
      const expected = `The active profile is ${name}.\nSource: settings.txt:2`;
      const passed = missing ? !answer.confident && Boolean(answer.text) : answer.confident && answer.text === expected;
      const detail = passed ? 'passed' : missing && answer.confident ? 'gave an unsupported answer' :
        !answer.text ? 'returned no answer' : !answer.confident ? 'withheld the answer' : 'value, sentence or cited line differed';
      results.push({ label, passed, detail });
    }
    return { model: cfg.OLLAMA_AGENT_MODEL, at: new Date().toISOString(), ms: Date.now() - started, results };
  } finally {
    for (const file of [settings, readme]) fs.rmSync(file, { force: true });
    fs.rmdirSync(root);
  }
}

function summary(run) {
  if (!run) return 'No completed local research check yet. Send `local research check`.';
  const passed = run.results.filter(r => r.passed).length;
  return [`Local research practice: ${passed}/${run.results.length} passed · ${run.model} · ${run.at.slice(0, 10)} · ${Math.round(run.ms / 1000)}s`,
    ...run.results.map(r => `${r.label}: ${r.detail}.`)].join('\n');
}

module.exports = { run, summary };
