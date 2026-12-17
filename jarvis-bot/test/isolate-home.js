'use strict';
// Dec 17: a full test run on Jarvis (as the jarvis user) replaced ~/hub/tasks/tasks.json with test fixtures.
// Every test file loads this first, so tests always run against a throwaway home folder, wherever they run.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
if(!process.env.JARVIS_TEST_HOME || !fs.existsSync(process.env.JARVIS_TEST_HOME))
  process.env.JARVIS_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'jarvis-test-home-'));
process.env.HOME=process.env.JARVIS_TEST_HOME;
