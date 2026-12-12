import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const studio=readFileSync(new URL('./cuktech-studio.js',import.meta.url),'utf8');
const chart=readFileSync(new URL('./power-chart.jsx',import.meta.url),'utf8');
test('history has scoped charcoal surface, right axis and bottom line legend',()=>{
 assert.match(studio,/const HISTORY_COLORS=/);
 assert.match(studio,/data-history-summary/);
 assert.match(studio,/\.chart-panel\{--page:#141719/);
 assert.match(studio,/\.chart-panel \.axis-y\{left:auto;right:-/);
 assert.match(studio,/\.chart-panel \.chart-meta\{order:5/);
});
test('history keeps real smooth observations and distinct coincident stroke patterns',()=>{
 assert.match(chart,/connectNulls=\{false\}/);assert.match(chart,/type="monotoneX"/);
 assert.match(chart,/strokeDasharray=\{\[undefined,'7 4','2 4','10 4 2 4','4 4'\]\[i\]\}/);
 assert.match(chart,/stopOpacity=\{i===0\?0\.18:0\.025\}/);
});
