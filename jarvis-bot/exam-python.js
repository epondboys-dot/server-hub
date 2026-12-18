'use strict';
// Python scenario of the model exam (Dec 17): X3 and booking style tasks, because Jarvis's projects are not only
// JavaScript. Graded by exam_runner.py. On the Mac the runner sits inside sandbox-exec (no file writes, network or new
// processes); anywhere else model code is refused unless EXAM_TRUSTED=1 (the reference check in the tests).
// Written for Python 3.9 (the Mac's python3). References live in test/exam-python.test.js.
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const T='throws';
const RUNNER=path.join(__dirname,'exam_runner.py');
const PROFILE='(version 1)(allow default)(deny network*)(deny file-write*)(allow file-write* (literal "/dev/null"))(deny process-fork)';
const tasks=[
  {id:'py-slot-minutes',fn:'slot_minutes',spec:'slot_minutes(s): turn a 12-hour time like "1:30 PM" (hour 1-12, two-digit minutes, AM or PM in any letter case, one space) into minutes since midnight. Raise ValueError for anything else.',
    tests:[[['1:30 PM'],810],[['12:00 PM'],720],[['12:15 AM'],15],[['9:05 am'],545],[['13:00 PM'],T],[['1:3 PM'],T],[['noon'],T]]},
  {id:'py-half-hour-slots',fn:'half_hour_slots',spec:'half_hour_slots(start, end): start and end are 24-hour "HH:MM" strings. Return 12-hour labels like "1:00 PM" every 30 minutes from start up to but not including end.',
    tests:[[['13:00','16:00'],['1:00 PM','1:30 PM','2:00 PM','2:30 PM','3:00 PM','3:30 PM']],[['11:30','12:30'],['11:30 AM','12:00 PM']],[['10:00','10:00'],[]],[['00:00','01:00'],['12:00 AM','12:30 AM']]]},
  {id:'py-moving-average',fn:'moving_average',spec:'moving_average(values, n): a list the same length as values; positions before the first full window are None, the rest are the average of the last n values rounded to 2 decimals.',
    tests:[[[[1,2,3,4,5],3],[null,null,2.0,3.0,4.0]],[[[],2],[]],[[[5],1],[5.0]],[[[1,2],3],[null,null]]]},
  {id:'py-dedupe-bookings',fn:'dedupe_bookings',spec:'dedupe_bookings(bookings): bookings are dicts with "athlete" and "slot". Keep the first booking for each athlete and slot, comparing athlete names without case and surrounding spaces. Keep the original order and the original dicts.',
    tests:[[[[{athlete:'Sam',slot:'1:00 PM'},{athlete:' sam ',slot:'1:00 PM'},{athlete:'Sam',slot:'1:30 PM'},{athlete:'Ana',slot:'1:00 PM'}]],[{athlete:'Sam',slot:'1:00 PM'},{athlete:'Sam',slot:'1:30 PM'},{athlete:'Ana',slot:'1:00 PM'}]],[[[]],[]]]},
  {id:'py-normalize-phone',fn:'normalize_phone',spec:'normalize_phone(s): keep only the digits of a US phone number. Ten digits, or eleven starting with 1, give "+1" and the ten digits. Anything else gives None.',
    tests:[[['(484) 555-0101'],'+14845550101'],[['1-484-555-0101'],'+14845550101'],[['555-0101'],null],[['+44 20 7946 0958'],null],[['2-484-555-0101'],null]]},
  {id:'py-iso-duration',fn:'iso_duration_seconds',spec:'iso_duration_seconds(s): seconds in an ISO-8601 duration with whole numbers of days, hours, minutes and seconds, such as "PT1H30M", "PT45S", "P1D" or "P1DT2H". Raise ValueError when it is malformed or has no parts.',
    tests:[[['PT1H30M'],5400],[['PT45S'],45],[['P1DT2H'],93600],[['P1D'],86400],[['1H'],T],[['PT'],T],[['P'],T],[['P1H'],T]]},
  {id:'py-parse-commands',fn:'parse_commands',spec:'parse_commands(text): find commands made of a verb (approve, merge, discard or details, any letter case) followed by a task id like T85. Pieces are separated by commas, semicolons or the word "and". Return [verb in lowercase, id in uppercase] pairs in order and ignore pieces that are not commands.',
    tests:[[['approve t85, merge T86'],[['approve','T85'],['merge','T86']]],[['discard T1 and details t2; hello'],[['discard','T1'],['details','T2']]],[[''],[]],[['Merge T9'],[['merge','T9']]]]},
  {id:'py-deep-merge',fn:'deep_merge',spec:'deep_merge(a, b): a new dict where nested dicts are merged recursively and b wins on conflicts; lists and other values from b replace those in a. Do not change a or b.',
    tests:[[[{x:{y:1,z:2},l:[1]},{x:{z:3},l:[2]}],{x:{y:1,z:3},l:[2]}],[[{},{a:1}],{a:1}],[[{a:{b:1}},{a:5}],{a:5}]]},
  {id:'py-batches',fn:'batches',spec:'batches(items, n): split items into lists of n (the last may be shorter). Raise ValueError when n is less than 1.',
    tests:[[[[1,2,3,4,5],2],[[1,2],[3,4],[5]]],[[[],3],[]],[[[1],0],T]]},
  {id:'py-safe-filename',fn:'safe_filename',spec:'safe_filename(s): remove every character except letters, digits, "-", "_", "." and spaces; turn spaces into "_"; collapse repeated "_"; strip leading dots and underscores; cut to 50 characters. Return "file" when nothing is left.',
    tests:[[['My Report: Q4.pdf'],'My_Report_Q4.pdf'],[['...hidden'],'hidden'],[[''],'file'],[['a  b'],'a_b'],[['x'.repeat(60)],'x'.repeat(50)]]},
  {id:'py-week-load',fn:'busiest_day',spec:'busiest_day(sessions): sessions are "YYYY-MM-DD HH:MM" strings. Return the weekday name (for example "Monday") with the most sessions; on a tie the earlier weekday in Monday-to-Sunday order wins; None for no sessions.',
    tests:[[[['2026-12-14 10:00','2026-12-15 10:00','2026-12-15 11:00']],'Tuesday'],[[['2026-12-20 09:00','2026-12-14 09:00']],'Monday'],[[[]],null]]},
];
function grade(task,code){
  const mac=process.platform==='darwin'&&fs.existsSync('/usr/bin/sandbox-exec');
  if(!mac&&process.env.EXAM_TRUSTED!=='1')return {passed:0,total:task.tests.length,error:'no sandbox here: Python tasks run only on the Mac'};
  const cmd=mac?['/usr/bin/sandbox-exec',['-p',PROFILE,'python3','-I','-B',RUNNER]]:[process.platform==='win32'?'python.exe':'python3',['-I','-B',RUNNER]];
  const r=spawnSync(cmd[0],cmd[1],{input:JSON.stringify({code,fn:task.fn,tests:task.tests}),encoding:'utf8',timeout:20000,maxBuffer:1<<20,
    env:{PATH:process.platform==='win32'?process.env.PATH:'/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin',PYTHONDONTWRITEBYTECODE:'1'}});
  let out;try{out=JSON.parse(String(r.stdout||'').trim().split('\n').pop());}catch{out={error:r.error?.code==='ETIMEDOUT'?'timed out':'no result'};}
  if(out.error)return {passed:0,total:task.tests.length,error:out.error};
  return {passed:out.results.reduce((a,b)=>a+b,0),total:task.tests.length};
}
function extract(text){
  let t=String(text||'').replace(/<think>[\s\S]*?<\/think>/g,'');
  if(t.includes('</think>'))t=t.slice(t.lastIndexOf('</think>')+8);
  const blocks=[...t.matchAll(/```(?:python|py)?[^\n]*\n([\s\S]*?)```/g)].map(m=>m[1]);
  return (blocks.length?blocks.at(-1):t).trim();
}
module.exports={tasks,grade,extract};
