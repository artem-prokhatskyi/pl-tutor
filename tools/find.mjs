import fs from 'node:fs';
import * as cheerio from 'cheerio';
const [,, dir] = process.argv;
for (let n=1;n<=16;n++){
  const $ = cheerio.load(fs.readFileSync(`${dir}/l${n}.html`,'utf8'));
  const rows=[];
  $('[data-exc-type]').each((_,e)=>{
    const p=$(e).closest('.panel'); const hid=p.children('.panel-heading').attr('id');
    const feats=[];
    if($(e).find('table').length) feats.push('table');
    if($(e).find('img').length) feats.push('img'+$(e).find('img').length);
    if($(e).find('[data-type=yesno]').length) feats.push('yesno');
    if($(e).find('.multi').length) feats.push('multi');
    if($(e).find('[data-audio]').length) feats.push('audio');
    if($(e).find('.dialog-comic').length) feats.push('comic');
    rows.push(`${hid||'?'}:${$(e).attr('data-exc-type')}${feats.length?'('+feats.join(',')+')':''}`);
  });
  console.log(`L${n}:`, rows.join(' '));
}
