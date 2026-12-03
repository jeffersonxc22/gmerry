// Rodar, da raiz do repositório: gjs -m tests/btree.test.mjs
import {btreeRects} from '../btree.js';

const AREA = {x: 12, y: 44, width: 1896, height: 1024};
const GAP = 12;

// A tabela de "A regra do BTree" em docs/designs/tiling-btree-gnome.md.
const TABLE = [
    '12,44 1896x1024',
    '12,44 942x1024 · 966,44 942x1024',
    '12,44 942x1024 · 966,44 942x506 · 966,562 942x506',
    '12,44 942x506 · 12,562 942x506 · 966,44 942x506 · 966,562 942x506',
    '12,44 942x506 · 12,562 942x506 · 966,44 942x506 · 966,562 465x506 · 1443,562 465x506',
    '12,44 942x506 · 12,562 942x506 · 966,44 465x506 · 1443,44 465x506 · 966,562 465x506 · 1443,562 465x506',
    '12,44 942x506 · 12,562 465x506 · 489,562 465x506 · 966,44 465x506 · 1443,44 465x506 · 966,562 465x506 · 1443,562 465x506',
    '12,44 465x506 · 489,44 465x506 · 12,562 465x506 · 489,562 465x506 · 966,44 465x506 · 1443,44 465x506 · 966,562 465x506 · 1443,562 465x506',
];

const fmt = rs => rs.map(r => `${r.x},${r.y} ${r.width}x${r.height}`).join(' · ');

function check(ok, what, rects) {
    if (!ok)
        throw new Error(`${what}: ${fmt(rects)}`);
}

check(btreeRects(0, AREA, GAP).length === 0, 'n=0 não devolveu lista vazia', []);

TABLE.forEach((row, i) => {
    const n = i + 1;
    const got = btreeRects(n, AREA, GAP);
    const want = row.split(' · ').map(s => s.split(/[ ,x]/).map(Number));
    const ok = got.length === n && want.every((w, j) =>
        [got[j].x, got[j].y, got[j].width, got[j].height].every((v, k) => Math.abs(v - w[k]) <= 1));
    check(ok, `n=${n} difere da tabela (esperado ${row})`, got);
});

const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width &&
    a.y < b.y + b.height && b.y < a.y + a.height;

for (let n = 1; n <= 12; n++) {
    const rs = btreeRects(n, AREA, GAP);
    check(rs.length === n, `n=${n} devolveu ${rs.length} retângulos`, rs);
    rs.forEach((r, i) => {
        check(r.width > 0 && r.height > 0, `n=${n} janela ${i + 1} sem tamanho`, rs);
        check(r.x >= AREA.x && r.y >= AREA.y && r.x + r.width <= AREA.x + AREA.width &&
            r.y + r.height <= AREA.y + AREA.height, `n=${n} janela ${i + 1} sai da área`, rs);
        rs.slice(i + 1).forEach((s, j) =>
            check(!overlap(r, s), `n=${n} janelas ${i + 1} e ${i + j + 2} se sobrepõem`, rs));
    });
}

// Comprimento ímpar: a primeira parte arredonda para baixo e a segunda fica com
// o pixel que sobra. A área da tabela só tem comprimentos pares e não pega isso.
const odd = btreeRects(2, {x: 0, y: 0, width: 1897, height: 100}, GAP);
check(odd[0].width === 942 && odd[1].x === 954 && odd[1].width === 943,
    'largura ímpar: esperado 942 | 954+943', odd);

print('btree: OK (tabela de 1 a 8, sobreposição e limites de 1 a 12, n=0, largura ímpar)');
