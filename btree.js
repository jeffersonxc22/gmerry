// Layout BTree portado do Krohnkite: https://github.com/anametologin/krohnkite
// (commit eba5558), de src/layouts/btreelayout.ts (create_parts e
// build_binary_tree), HalfSplitLayoutPart.apply em src/layouts/layoutpart.ts e
// LayoutUtils.splitWeighted em src/layouts/layoututils.ts.
//
// SPDX-FileCopyrightText: 2018 Eon S. Jeon <esjeon@hyunmu.am>
// SPDX-FileCopyrightText: 2024 Vjatcheslav V. Kolchkov <akl334@protonmail.ch>
// SPDX-License-Identifier: MIT
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in
// all copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.
//
// O porte é mais curto que o original porque aqui a proporção é sempre meio a
// meio e não há redimensionamento.

// Retângulos {x, y, width, height} de `count` janelas em `area`, na ordem delas.
export function btreeRects(count, area, gap) {
    if (count === 0)
        return [];
    let primary = 1;
    if (count > 2) {
        // A constante em vez de Math.log2 é a do original, que mira ES5.
        const level = Math.ceil(Math.log(count) * 1.442695);
        const cap = 2 ** (level - 1);
        const half = 2 ** (level - 2);
        primary = count > cap + half ? count - cap : half;
    }
    return split(area, count, primary, true, gap);
}

// O original limita a profundidade da árvore ao nível da raiz, mas como cada nó
// entrega a metade (piso) à primária, o limite nunca é atingido.
function split(rect, count, primary, horizontal, gap) {
    if (count === 1)
        return [rect];
    const [pos, len] = horizontal ? ['x', 'width'] : ['y', 'height'];
    const first = Math.floor((rect[len] - gap) / 2);
    // splitWeighted dá à segunda parte o pixel que sobra quando o espaço é ímpar.
    const a = {...rect, [len]: first};
    const b = {...rect, [pos]: rect[pos] + first + gap, [len]: rect[len] - first - gap};
    const rest = count - primary;
    return split(a, primary, Math.floor(primary / 2), !horizontal, gap)
        .concat(split(b, rest, Math.floor(rest / 2), !horizontal, gap));
}
