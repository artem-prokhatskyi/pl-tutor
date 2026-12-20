// Debug helper: print a compact outline of one exercise panel from the source HTML.
import fs from 'node:fs';
import * as cheerio from 'cheerio';
const [,, file, ...ids] = process.argv;
const $ = cheerio.load(fs.readFileSync(file, 'utf8'));
const KEEP = ['data-audio','data-correct','data-answer','data-group','data-type','data-exc-type','data-order','data-correct-order','data-target','src','id','data-basketid','placeholder','colspan','rowspan'];
function out(el, d) {
  if (el.type === 'text') { const t = el.data.replace(/\s+/g,' ').trim(); if (t) console.log(' '.repeat(d) + JSON.stringify(t)); return; }
  if (el.type !== 'tag') return;
  const a = el.attribs || {};
  const cls = (a.class||'').split(/\s+/).filter(c=>c && !/^col-|^btn$|btn-default|pull-|text-center|^clear$/.test(c)).join('.');
  const attrs = KEEP.filter(k => a[k] !== undefined).map(k => `${k}=${JSON.stringify(a[k])}`).join(' ');
  console.log(' '.repeat(d) + el.name + (cls?'.'+cls:'') + (attrs?' '+attrs:''));
  for (const c of el.children||[]) out(c, d+1);
}
for (const id of ids) {
  const h = $('#'+id);
  console.log('=====', id, h.text().replace(/\s+/g,' ').trim());
  const panel = h.closest('.panel');
  panel.children('.panel-body').each((_, b) => out(b, 0));
}
