// 問題データの検査スクリプト。
// 使い方: node tools/validate.mjs
// 文字数オーバー・打てない文字・重複・改行の印（⏎ →）の置き方・言語の定義（ext / comment / indent）・
// manifest の書き漏れを見つけて知らせる。文字数と重複は、印を空白に直した 1 行の形で調べる。
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sandbox = { window: {}, console: { warn() {} } };
sandbox.window = sandbox;
vm.createContext(sandbox);

const run = file => vm.runInContext(readFileSync(join(root, file), 'utf8'), sandbox, { filename: file });

run('data/registry.js');
run('data/manifest.js');

const listed = sandbox.CODTEC_LANG_FILES;
const onDisk = readdirSync(join(root, 'data/langs')).filter(f => f.endsWith('.js')).map(f => f.slice(0, -3));
const problems = [];

for (const name of onDisk) {
    if (!listed.includes(name)) problems.push(`data/langs/${name}.js が manifest.js に書かれていません`);
}
for (const name of listed) {
    if (!onDisk.includes(name)) {
        problems.push(`manifest.js の '${name}' に対応するファイルがありません`);
        continue;
    }
    run(`data/langs/${name}.js`);
}

const { Codtec } = sandbox;
problems.push(...Codtec.warnings);

// 言語の定義に ext と comment が書かれているか（書かれていなくても動くが、書き忘れを知らせる）
for (const name of listed) {
    if (!onDisk.includes(name)) continue;
    const src = readFileSync(join(root, `data/langs/${name}.js`), 'utf8');
    if (!/^\s+ext:/m.test(src)) problems.push(`data/langs/${name}.js に ext（拡張子）がありません`);
    if (!/^\s+comment:/m.test(src)) console.log(`（data/langs/${name}.js に comment がないので、解説は「※ 」付きで出ます）`);
}

let total = 0;
let marked = 0;
for (const lang of Codtec.languages) {
    const counts = Codtec.COURSES.map(c => `${c.id} ${(lang.sets[c.id] || []).length}`).join(' / ');
    const multi = Object.values(lang.sets).flat().filter(item => item.breaks.length > 0).length;
    const multiText = multi > 0 ? `  改行あり ${multi} 問` : '';
    console.log(`${lang.name.padEnd(13)} .${lang.ext.padEnd(10)} ${String(lang.total).padStart(4)} 問  (${counts})${multiText}`);
    total += lang.total;
    marked += multi;
}
console.log(`\n合計: ${Codtec.languages.length} 言語 / ${total} 問（改行の印がある問題 ${marked} 問）`);

if (problems.length > 0) {
    console.error(`\n問題が ${problems.length} 件見つかりました:`);
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
}
console.log('問題は見つかりませんでした。');
