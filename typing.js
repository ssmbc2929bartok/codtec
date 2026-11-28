// typing.js
// 打鍵の判定だけを受け持つ部分。画面には触らないので、node からも同じコードで動きを確かめられる。
// script.js は、ここが返す結果と各文字の状態（states）を見て、画面を書き換える。
(function (global) {
    'use strict';

    // 各文字の状態（script.js が、そのまま span の class に使う）
    //   ''           : まだ打っていない
    //   'current'    : 次に打つ文字
    //   'cleared'    : 打った文字
    //   'auto'       : 自動で入った閉じ側（まだ通り過ぎていない）
    //   'cleared auto' : 自動で入って、通り過ぎた文字（閉じ側・空白・改行）

    // 打ち手を作る。typeOver（飛び越えた文字の覚え）は問題をまたいで持ち越すので、ここに置く
    function createTyper() {
        return { item: null, text: '', editor: false, charIdx: 0, pairs: {}, auto: new Set(), breaks: new Set(), states: [], typeOver: [] };
    }

    // 問題を 1 つ読み込む。editor が true なら、閉じ側の自動入力と、改行の位置の自動入力を使う
    function load(t, item, editor) {
        t.item = item;
        t.text = item.text;
        t.editor = editor;
        t.charIdx = 0;
        t.pairs = editor ? global.Codtec.findPairs(item) : {};
        t.auto = new Set(); // 自動で入った閉じ側の位置
        // 改行の位置（text の中では空白 1 つ）。エディタでは改行と字下げが自動で入るので、打たなくてよい
        t.breaks = new Set(editor && item.breaks ? item.breaks.map(b => b.at) : []);
        t.states = Array.from(t.text, () => '');
        if (t.text.length > 0) t.states[0] = 'current';
    }

    // 問題文が開き括弧で終わっていて、その閉じ側が問題文の中にないとき、閉じ側の文字を返す。
    // エディタでは、次の行にこの閉じ側を自動で表示する（打たなくてよい）
    const OPEN_TO_CLOSE = { '(': ')', '[': ']', '{': '}' };
    function trailingCloser(item) {
        const last = item.text.length - 1;
        const close = OPEN_TO_CLOSE[item.text[last]];
        if (!close) return '';
        return global.Codtec.findPairs(item)[last] === undefined ? close : '';
    }

    // キーを 1 つ打つ。key は KeyboardEvent.key と同じ形（1 文字）。
    // 返り値: 'hit'（正しい）/ 'done'（正しくて、問題を打ち終えた）/ 'forgiven'（打ち直しを見逃した）/
    //         'ignored'（要らない空白。ミスにしない）/ 'miss'（ミス）
    function press(t, key) {
        const target = t.text;

        if (key === target[t.charIdx]) {
            // 先へ進んだので、打ち直しの見逃しは終わり。ただし空白のときは残す。
            // 「} = x」のように飛び越えた先が空白だと、打ち直しの空白と区別がつかないため
            if (key !== ' ') t.typeOver = [];
            t.states[t.charIdx] = 'cleared';

            // エディタ: 開きを打ったら、対応する閉じ側を入力済みにする
            const close = t.pairs[t.charIdx];
            if (close !== undefined) {
                t.auto.add(close);
                // 「{ x }」のように開きのすぐ後ろが空白の対では、閉じ側の手前の空白も入力済みにする
                if (target[t.charIdx + 1] === ' ' && target[close - 1] === ' ' && close - 1 > t.charIdx + 1) {
                    t.auto.add(close - 1);
                    t.states[close - 1] = 'auto';
                }
                t.states[close] = 'auto';
            }
            t.charIdx++;

            // 自動で入った閉じ側と、改行の位置は飛び越える。癖で打ち直しても見逃せるよう、文字を覚えておく
            while (t.auto.has(t.charIdx) || t.breaks.has(t.charIdx)) {
                t.states[t.charIdx] = 'cleared auto';
                t.typeOver.push(target[t.charIdx]);
                t.charIdx++;
            }

            if (t.charIdx < target.length) {
                t.states[t.charIdx] = 'current';
                return 'hit';
            }
            // 次の行に自動で出した閉じ側も、癖で打ったときに見逃す
            const closer = t.editor ? trailingCloser(t.item) : '';
            if (closer) t.typeOver.push(closer);
            return 'done';
        }

        // エディタ: 自動で入った閉じ側や空白を、いつもの癖で打ち直したぶんは見逃す。
        // 飛び越えた文字の途中から打ち直しても合うように、その文字までをまとめて消す。
        // ただし空白は、覚えの先頭にあるときだけ消す。改行のあとの字下げで空白をいくつも打ったとき、
        // 覚えの中の閉じ側まで飛び越えて消してしまわないようにするため（要らない空白はもともとミスにしない）
        const typedOver = key === ' ' ? (t.typeOver[0] === ' ' ? 0 : -1) : t.typeOver.indexOf(key);
        if (typedOver !== -1) {
            t.typeOver.splice(0, typedOver + 1);
            return 'forgiven';
        }

        // スペースが不要な場所でのスペースはミスに数えない
        if (key === ' ') return 'ignored';
        return 'miss';
    }

    global.CodtecTyping = { createTyper, load, press, trailingCloser };
})(typeof window !== 'undefined' ? window : globalThis);
