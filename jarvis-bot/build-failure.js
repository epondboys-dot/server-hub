'use strict';
const {mask} = require('./training');

function buildFailure(stdout, stderr) {
  const lines = mask(stdout + '\n' + stderr).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const header = lines.find(line => line.startsWith('BUILD FAILED'));
  if (!header) return null;
  const errors = lines.filter(line => /\berror\s+[A-Z]+\d+\b|:\s*(?:fatal\s+)?error\b|\berror:/i.test(line));
  const details = errors.length ? [...new Set(errors)].slice(0,4) : lines.filter(line => line !== header).slice(-4);
  return [header.slice(0,350), ...details.map(line => line.slice(0,330))].join('\n');
}
module.exports = {buildFailure};
