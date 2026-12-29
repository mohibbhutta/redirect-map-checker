import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCSV,auditMap,validateOrigin} from './validator.mjs';
const origin='https://example.com';
const check=(rows)=>auditMap('source,destination,status\n'+rows,origin);
test('CSV handles quoted commas, escaped quotes, CRLF, blank rows and BOM',()=>{
  assert.deepEqual(parseCSV('\uFEFFsource,destination\r\n"/x,a","/q""q"\r\n\r\n'),[['source','destination'],['/x,a','/q"q']]);
});
test('malformed CSV and origin rejected',()=>{
  assert.throws(()=>parseCSV('"unclosed'));assert.throws(()=>validateOrigin('https://example.com/path'));assert.equal(check('/x,ftp://abc,301').summary.errors,1);
});
test('clean redirect and default status',()=>{
  assert.equal(check('/old,/new,301').summary.clean,1);
  assert.equal(auditMap('source,destination\n/a,/b',origin).rows[0].status,'301');
});
test('detects conflicts and duplicates',()=>{
  const r=check('/a,/b,301\n/a,/c,301\n/x,/y,302\n/x,/y,302');
  assert.deepEqual(r.summary,{total:4,errors:2,warnings:2,clean:0});
  assert.equal(r.rows[0].issues[0].code,'conflict');
});
test('detects multi-node loops and incoming links',()=>{
  const r=check('/a,/b,301\n/b,/a,301\n/c,/a,301');
  assert.equal(r.summary.errors,3);assert.equal(r.rows[2].issues[0].code,'cycle-path');
});
test('identifies self redirects, chain and external destination',()=>{
  const r=check('/self,/self,301\n/a,/b,301\n/b,/c,301\n/ext,https://example.org/x,302');
  assert.equal(r.rows[0].issues[0].code,'self'); assert.equal(r.rows[1].issues[0].code,'chain');assert.equal(r.rows[3].issues[0].code,'external-destination');
});
test('invalid statuses and URLs; fragment ignored for self-check',()=>{
  const r=check('/a,javascript:alert(1),301\n/x,/z,200\n/a#top,/a,301');
  assert.equal(r.summary.errors,3);assert.ok(r.rows[2].issues.some(i=>i.code==='self'));
});
test('query strings are distinct; absolute and relative match on same origin',()=>{
  const r=check('https://example.com/a?x=1,/b,301\n/a?x=2,/c,301\n/b,/done,301');
  assert.equal(r.summary.clean,2);assert.equal(r.rows[0].issues[0].code,'chain');
});
test('oversized input and invalid header are rejected',()=>{
  assert.throws(()=>auditMap('oops,wrong\n/a,/b',origin));
  assert.throws(()=>parseCSV('a'.repeat(1_000_001)));
});

test('incoming redirects to a self loop are flagged',()=>{const r=check('/self,/self,301\n/a,/self,301');assert.equal(r.summary.errors,2);assert.ok(r.rows[1].issues.some(i=>i.code==='cycle-path'));});
