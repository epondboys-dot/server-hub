'use strict';
// Refusals must run before learned phrases, clarification replies and the language model.
const clean = text => String(text).toLowerCase().replace(/[’]/g, "'").replace(/[.!?]+$/g, '').trim();
function refusal(text, history = [], pending = false) {
  const t = clean(text).replace(/^(?:no[, ]+|please )/, '');
  if (/^(?:do not|don't|dont|never) (?:restart|reboot)(?: (?:the )?(?:pa[ -]?)?(?:pc|computer|machine|it))?(?: (?:please|now|yet))?$/.test(t) ||
      /^(?:cancel|stop|abort) (?:the )?(?:(?:pa[ -]?pc )?restart|reboot)$/.test(t)) return true;
  const last = [...history].reverse().find(m => m.role === 'assistant');
  const offered = last && /(?:restart|reboot).*(?:pa[ -]?pc)|(?:pa[ -]?pc).*(?:restart|reboot)/i.test(last.content);
  return Boolean(pending || offered) && /^(?:no|no thanks|not now|never mind|nevermind|cancel that|don't do that|do not do that|leave it alone)$/.test(clean(text));
}
function question(text) {
  const t = clean(text);
  if (/\b(?:add|implement|change|disable|remove|build)\b/.test(t)) return false;
  return /\b(?:restart|reboot|power outage|power cut)\b/.test(t) &&
    /\b(?:pa[ -]?pc|pcs|computer|machines?)\b/.test(t) &&
    /^(?:if |what |will |would |can |could |should |is |are |do |does |how )/.test(t);
}
function answer(h) {
  const lines = ['PA PC work pauses during a restart and Windows updates. Jarvis itself runs on a separate Mac.'];
  if (!h) lines.push('I could not get fresh PA PC readings. The setup is intended to sign in automatically, but I cannot verify its current settings.');
  else {
    lines.push(h.autoLogonEnabled === true
      ? 'Automatic Windows sign-in is enabled. If it succeeds after the restart, you do not need to be physically there to sign in.'
      : h.autoLogonEnabled === false ? 'Automatic Windows sign-in is disabled. Desktop-dependent Codex work needs a Windows desktop sign-in after boot.'
        : 'The setup expects automatic Windows sign-in, but this worker did not report its current setting.');
    lines.push('Desktop now: ' + (h.desktopUser ? 'signed in.' : 'no signed-in user reported.') +
      ' Codex runner: ' + (h.codexRunner ? (h.codexRunnerState === 'Disabled' ? 'disabled.' : 'registered; registration alone does not prove a job can run.') : 'not found.'));
    lines.push('SSH at boot: ' + (h.sshStartMode === 'Auto' ? 'automatic.' : h.sshStartMode ? h.sshStartMode + '.' : 'not reported.'));
  }
  lines.push('Termius/SSH does not itself create the Windows desktop session Codex needs. A direct Florida/phone connection needs its own verified network route and login.');
  lines.push('An enabled setting is not a successful reboot test. Power-cut recovery also depends on firmware power-on settings, the UPS and networking.');
  lines.push('Nothing has been scheduled or restarted.');
  return lines.join('\n');
}
module.exports = { refusal, question, answer };
