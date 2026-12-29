import {auditMap, MAX_CHARS} from './validator.mjs';
const $ = id => document.getElementById(id);
const sample = 'source,destination,status\n/old-about,/about,301\n/blog/old,/blog,new\n/legacy,/about,301\n/legacy,/contact,301\n/shop-old,/shop,301\n/shop,/store,301\n/loop-a,/loop-b,301\n/loop-b,/loop-a,301\n/external,https://example.org/page,302\n/old-about,/about,301';
let report = null;
function showError(message) {
  $('error').textContent = message; $('error').hidden = !message;
}
function resetReport() {
  report = null; $('empty').hidden = false; $('result-body').hidden = true;
  $('status').textContent = 'Run an analysis to see your results.';
  for (const id of ['total','clean','warning','errors']) $(id).textContent = '0';
}
function cell(value) { const td = document.createElement('td'); td.textContent = value; return td; }
function renderRows() {
  if (!report) return;
  const rows = report.rows.filter(r => $('filter').value === 'all' || r.issues.length);
  const fragment = document.createDocumentFragment();
  for (const row of rows) {
    const tr = document.createElement('tr');
    const mapping = cell(row.source + ' → ' + row.destination); mapping.className = 'mapping';
    const details = document.createElement('td'), badge = document.createElement('span');
    const severity = row.issues.some(i=>i.severity==='error') ? 'error' : row.issues.length ? 'warning' : 'clean';
    badge.className = 'badge ' + severity; badge.textContent = severity; details.append(badge);
    if (row.issues.length) { const ul = document.createElement('ul'); for (const issue of row.issues) { const li=document.createElement('li'); li.textContent=issue.message; ul.append(li); } details.append(ul); }
    tr.append(cell(row.row), mapping, cell(row.status), details); fragment.append(tr);
  }
  if (!rows.length) { const tr=document.createElement('tr');const td=cell('No matching rows.');td.colSpan=4;tr.append(td);fragment.append(tr); }
  $('rows').replaceChildren(fragment);
}
function analyze() {
  showError(''); resetReport();
  try {
    report = auditMap($('csv').value, $('origin').value);
    const s=report.summary;
    $('total').textContent=s.total;$('clean').textContent=s.clean;$('warning').textContent=s.warnings;$('errors').textContent=s.errors;
    $('status').textContent=`Analyzed ${s.total} mappings: ${s.errors} error rows, ${s.warnings} warning rows.`;
    $('empty').hidden=true;$('result-body').hidden=false;renderRows();
  } catch (err) { showError(err.message); }
}
$('sample').addEventListener('click',()=>{$('origin').value='https://example.com';$('csv').value=sample;analyze();});
$('analyze').addEventListener('click',analyze);$('filter').addEventListener('change',renderRows);
$('file').addEventListener('change',async e=>{
  const file=e.target.files[0];if (!file)return;
  showError('');resetReport();
  try{if(file.size>MAX_CHARS*4)throw new Error('File is too large.');$('csv').value=await file.text();analyze();}
  catch(err){showError(err.message);}finally{e.target.value='';}
});
$('export').addEventListener('click',()=>{
  if(!report)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='redirect-audit.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
