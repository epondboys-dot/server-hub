'use strict';
// Dec 17: a full test run on Jarvis (as the jarvis user) replaced ~/hub/tasks/tasks.json with test fixtures.
// Every test file loads this first, so tests always run against a throwaway home folder, wherever they run.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
// Never reuse an inherited directory. Parallel test files must not share task records.
const home=fs.mkdtempSync(path.join(os.tmpdir(),'jarvis-test-home-'));
process.env.JARVIS_TEST_HOME=process.env.HOME=home;
if(process.platform==='win32')process.env.USERPROFILE=home;
if(os.homedir()!==home)throw Error('Unable to isolate Jarvis test home');
