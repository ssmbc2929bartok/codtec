// script.js
// ゲーム本体。問題データは data/ 以下にあり、ここでは扱い方だけを決める。
(function () {
    'use strict';

    const TRIAL_WORDS = 10;
    const COUNTDOWN_STEP_MS = 800;
    // ゲームが終わったとき、結果画面へ進む前に見せる表示（kind ごとの文面と、見せておく時間）
    const ENDINGS = {
        finish: { title: 'FINISH!', note: 'all tasks completed. exit code 0.', ms: 1100 },
        timeup: { title: 'TIME UP!', note: 'timeout: time limit exceeded.', ms: 1100 },
        dead: { title: 'TERMINATED', note: 'fatal: mistyped key. process terminated.', ms: 1400 },
    };

    const SITE_URL = 'https://ssmbc2929bartok.github.io/codtec/';
    const PORTAL_URL = 'https://ssmbar.com/';
    const FEEDBACK_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSfiswxbXdiDrfv-ioF_M2Tyt3Vjkeo6WETMfemG2dpUdL4AQA/viewform';

    // モードの定義。どのモードも、次の 4 つのルールの組み合わせで動く（0 や省略は「なし」）。
    //   words   : この問題数を打ち切ったら終了
    //   seconds : 持ち時間（秒）。なくなったら終了
    //   bonus   : 1 問クリアするごとに持ち時間へ足す秒数
    //   bonusCurve : クリアした問題数に応じて、足す秒数を変える表（wordBonus を参照）
    //   penalty : 1 回ミスするごとに持ち時間から引く秒数（0.1 秒きざみ）
    //   penaltyCurve : クリアした問題数に応じて、1 回のミスで引く秒数を変える表（missPenalty を参照）
    //   lives   : ミスがこの回数に達したら終了
    // score は記録の種類（'time' は短いほど良い時間、'words' は多いほど良い問題数、'none' は記録なし）。
    // milestone を付けたモードでは、その問題数をクリアするごとに短い知らせを出す。
    // short は、メニューのボタンと X のシェア文面に書く短い名前。color はメニューの枠線と結果のスコアに使う色。
    // MARATHON で 1 問クリアするごとに増える時間。クリアした問題数が from 以上になったら、次の 1 問から add 秒になる
    //   49 問まで: +10 秒 → 50 問から: +7 秒 → 100 問から: +5 秒 → 200 問から: +3 秒 → 500 問から: +1 秒
    const MARATHON_BONUS = [
        { from: 0, add: 10 },
        { from: 50, add: 7 },
        { from: 100, add: 5 },
        { from: 200, add: 3 },
        { from: 500, add: 1 },
    ];

    // MARATHON のミスのペナルティ。start 問クリアしたら base 秒になり、
    // そのあとは every 問クリアするごとに増える（増える量は、何問目までかで steps から選ぶ）。
    //   10 問: 0.1 秒 → 20〜50 問: +0.1 秒ずつ → 60〜100 問: +0.2 秒ずつ → 110 問以降: +0.3 秒ずつ
    // max 秒より重くはならない（220 問で 5 秒に届く）。
    const MARATHON_PENALTY = {
        start: 10,
        base: 0.1,
        every: 10,
        max: 5,
        steps: [
            { until: 50, add: 0.1 },
            { until: 100, add: 0.2 },
            { until: Infinity, add: 0.3 },
        ],
    };

    const MODES = [
        { id: 'time-trial', label: `${TRIAL_WORDS} WORDS TRIAL`, short: '10W TRIAL', desc: `${TRIAL_WORDS} 問を打ち切るまでの速さを競う`, rules: { words: TRIAL_WORDS }, score: 'time', color: '#ffd700' },
        { id: 'score-attack', label: '30s SCORE ATTACK', short: '30s ATTACK', desc: '30 秒間で何問打てるかを競う', rules: { seconds: 30 }, score: 'words', color: '#00ffcc' },
        { id: 'score-attack-60', label: '60s SCORE ATTACK', short: '60s ATTACK', desc: '60 秒間で何問打てるかを競う', rules: { seconds: 60 }, score: 'words', color: '#ff7ad9' },
        { id: 'score-attack-120', label: '120s SCORE ATTACK', short: '120s ATTACK', desc: '120 秒間で何問打てるかを競う', rules: { seconds: 120 }, score: 'words', color: '#9d8cff' },
        { id: 'marathon', label: 'MARATHON', short: 'MARATHON', desc: '持ち時間 30 秒で開始。1 問クリアするごとに時間が増えるが、進むほど増える量は減り、ミスで減る量は増える', rules: { seconds: 30, bonus: 10, bonusCurve: MARATHON_BONUS, penaltyCurve: MARATHON_PENALTY }, milestone: 10, score: 'words', color: '#ffa94d' },
        { id: 'sudden-death', label: 'SUDDEN DEATH', short: 'SUDDEN DEATH', desc: '1 回でもミスしたら終了。何問続けられるかを競う', rules: { lives: 1 }, score: 'words', color: '#ff5555' },
        { id: 'custom', label: 'CUSTOM', short: 'CUSTOM', desc: 'ルールを自分で決めて遊ぶ。記録は保存されない', rules: null, score: 'none', color: '#c9d1d9' },
    ];

    // CUSTOM モードの初期設定と、各項目の上限
    const CUSTOM_DEFAULT = { words: 0, seconds: 60, bonus: 5, penalty: 0, lives: 3 };
    const CUSTOM_MAX = { words: 999, seconds: 3600, bonus: 60, penalty: 10, lives: 99 };

    // ルールの値を 0 以上・上限以下の数にする。penalty だけは 0.1 秒きざみ、ほかは整数
    function clampRule(key, value) {
        const raw = Number(value);
        if (!Number.isFinite(raw)) return 0;
        const n = key === 'penalty' ? Math.round(raw * 10) / 10 : Math.floor(raw);
        return Math.min(Math.max(n, 0), CUSTOM_MAX[key]);
    }

    // ルールを { words, seconds, bonus, penalty, lives } の数にそろえる
    function normalizeRules(raw) {
        const rules = {};
        Object.keys(CUSTOM_MAX).forEach(key => {
            rules[key] = clampRule(key, raw && raw[key]);
        });
        if (!rules.seconds) { rules.bonus = 0; rules.penalty = 0; } // 持ち時間がなければ増減もない
        rules.penaltyCurve = (raw && raw.penaltyCurve) || null;
        rules.bonusCurve = (raw && raw.bonusCurve) || null;
        // 終わる条件が 1 つもないと終われないので、10 問で終わるようにする
        if (!rules.words && !rules.seconds && !rules.lives) rules.words = TRIAL_WORDS;
        return rules;
    }

    // ルールを短い英語の説明にする（結果画面とシェア文面で使う）
    function ruleSummary(rules) {
        const parts = [];
        if (rules.words) parts.push(`${rules.words} words`);
        if (rules.seconds) parts.push(`${rules.seconds}s`);
        if (rules.bonus) parts.push(`+${rules.bonus}s/word`);
        if (rules.penalty) parts.push(`-${rules.penalty}s/miss`);
        if (rules.lives) parts.push(`${rules.lives} miss limit`);
        return parts.join(', ');
    }

    const $ = id => document.getElementById(id);
    const menuScreen = $('menu-screen');
    const gameScreen = $('game-screen');
    const resultScreen = $('result-screen');
    const wordDisplay = $('word-display');
    const noteDisplay = $('note-display');
    const infoDisplay = $('game-info');
    const timerDisplay = $('timer-display');
    const startBtn = $('start-btn');
    const pauseOverlay = $('pause-overlay');
    const menuMessage = $('menu-message');
    const courseTag = $('course-tag');
    const customPanel = $('custom-panel');
    const toast = $('toast');
    const pauseBtn = $('pause-btn');
    const editorBox = $('editor');
    const edCode = $('ed-code');

    // phase: 'loading' | 'menu' | 'countdown' | 'playing' | 'paused' | 'ending' | 'result'
    let phase = 'loading';
    // 入力のしかた。editor では、VS Code 風のエディタ画面で打つ。開きの括弧や引用符を打つと対応する閉じ側が、
    // { x } のような対では閉じ側の手前の空白も、改行の位置では改行と字下げが自動で入る。
    // record は記録のキーの末尾に付ける印。v3 のエディタは画面と打つキーが変わったので、記録を新しく始める
    // （v2 の「_editor」「_editor-space」の記録は消さずに残してあるが、表示はしない）
    const INPUTS = [
        { id: 'normal', label: 'NORMAL', record: '', desc: '表示されたとおりに、すべての文字を自分で打つ' },
        { id: 'editor', label: 'EDITOR', short: 'EDITOR', record: '_editor3', desc: 'エディタ画面で打つ。( [ { " \' ` の閉じ側と、改行・字下げは自動で入る。記録は NORMAL と別に保存する' },
    ];
    // v2 までの入力のしかたで、いまはないもの → 代わりに使うもの
    const OLD_INPUTS = { 'editor-space': 'editor' };

    let selection = { lang: 'cpp', course: 'all', mode: 'time-trial', input: 'normal', custom: { ...CUSTOM_DEFAULT } };
    let game = null;
    let timerInterval = null;
    let countdownTimeout = null;

    // --- 保存（localStorage が使えない環境でも動くようにする） ---

    const store = {
        get(key) {
            try { return localStorage.getItem(key); } catch (e) { return null; }
        },
        set(key, value) {
            try { localStorage.setItem(key, value); } catch (e) { /* 保存できなくても続行 */ }
        },
    };

    // v1 の記録をそのまま引き継げるよう、全コースのときは従来と同じキーを使う
    // エディタは打つキーが少ないので、記録を別に保存する（キーの末尾に INPUTS の record を付ける）
    function bestKey(sel) {
        const base = sel.course === 'all'
            ? `best_${sel.lang}_${sel.mode}`
            : `best_${sel.lang}_${sel.course}_${sel.mode}`;
        const input = INPUTS.find(i => i.id === sel.input);
        return base + (input ? input.record : '');
    }

    function readBest(sel) {
        if (getMode(sel.mode).score === 'none') return null; // CUSTOM は記録を保存しない
        const raw = store.get(bestKey(sel));
        const value = raw === null ? NaN : parseFloat(raw);
        return Number.isFinite(value) ? value : null;
    }

    function formatScore(mode, value) {
        return mode.score === 'time' ? `${value.toFixed(2)}s` : wordsText(value);
    }

    // 「1 WORD」「2 WORDS」のように、数に合わせて書く
    function wordsText(count) {
        return `${count} ${count === 1 ? 'WORD' : 'WORDS'}`;
    }

    function getMode(id) {
        return MODES.find(m => m.id === id);
    }

    // 言語横断を必ず使うモード（問題切れを防ぐため、全言語・全コースから出題する）
    const MIX_ONLY_MODES = ['marathon'];

    // 実際に出題に使うコース。言語横断が必須のモードでは、選んだコースにかかわらず全コースになる
    function activeCourse(sel = selection) {
        return MIX_ONLY_MODES.includes(sel.mode) ? 'all' : sel.course;
    }

    // 「選んだ複数の言語から出題する」ことを表す、言語の id
    const PICK_ID = 'pick';

    // 実際に出題に使う言語の id。言語横断が必須のモードでは、選んだ言語にかかわらず全言語になる
    function activeLang(sel = selection) {
        return MIX_ONLY_MODES.includes(sel.mode) ? Codtec.MIX_ID : sel.lang;
    }

    // PICK LANGS で選ばれている言語の id（登録されている言語だけ、メニューと同じ並び順）
    function pickedIds(sel = selection) {
        const picked = Array.isArray(sel.picked) ? sel.picked : [];
        return Codtec.languages.map(l => l.id).filter(id => picked.includes(id));
    }

    // 実際に出題に使う言語（問題のまとまり）を返す
    function activeLangData(sel = selection) {
        const id = activeLang(sel);
        if (id !== PICK_ID) return Codtec.get(id);
        const ids = pickedIds(sel);
        return Codtec.combine(PICK_ID, `${ids.length} LANGS`, ids);
    }

    // 記録を保存するときの言語の名前。PICK LANGS は言語の組み合わせごとに分ける
    function recordLang(sel = selection) {
        const id = activeLang(sel);
        return id === PICK_ID ? `pick-${pickedIds(sel).join('+')}` : id;
    }

    const langName = id => Codtec.get(id).name;
    // コースの選択は 1 つの文字列で持つ。'all' か、コースの id を「+」でつないだもの（'basics' や 'basics+stdlib'）
    const courseIds = course => (course === 'all' ? [] : course.split('+'));
    const courseLabel = course => (course === 'all'
        ? 'ALL'
        : courseIds(course).map(id => Codtec.COURSES.find(c => c.id === id).label).join(' + '));

    // 選んだコースを、その言語にあるものだけにして並び順をそろえる。何も残らないときと全部選んだときは 'all'
    function normalizeCourse(lang, course) {
        const available = availableCourses(lang).filter(id => id !== 'all');
        const wanted = typeof course === 'string' ? courseIds(course) : [];
        const ids = available.filter(id => wanted.includes(id));
        return ids.length === 0 || ids.length === available.length ? 'all' : ids.join('+');
    }

    // --- 画面の切り替え ---

    function show(screen) {
        menuScreen.hidden = screen !== 'menu';
        gameScreen.hidden = screen !== 'game';
        resultScreen.hidden = screen !== 'result';
    }

    // --- メニュー ---

    function makeChip(text, count, active, onClick, course) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'chip' + (active ? ' active' : '');
        btn.textContent = text;
        if (course) btn.dataset.course = course; // コースの色を付ける
        if (count !== null) {
            const small = document.createElement('small');
            small.textContent = count;
            btn.appendChild(small);
        }
        btn.addEventListener('click', onClick);
        return btn;
    }

    function availableCourses(lang) {
        return ['all', ...Codtec.COURSES.filter(c => lang.sets[c.id] && lang.sets[c.id].length > 0).map(c => c.id)];
    }

    function makeLangRow(labelText, langs) {
        const row = document.createElement('div');
        row.className = 'lang-group';
        const label = document.createElement('span');
        label.className = 'group-label';
        label.textContent = labelText;
        const chips = document.createElement('div');
        chips.className = 'group-chips';
        langs.forEach(l => {
            const picking = activeLang() === PICK_ID && Codtec.languages.includes(l);
            const chip = makeChip(l.name, null, l.id === activeLang(), () => (picking ? togglePick(l.id) : select({ lang: l.id })));
            if (picking && pickedIds().includes(l.id)) chip.classList.add('picked');
            chips.appendChild(chip);
        });
        row.append(label, chips);
        return row;
    }

    // PICK LANGS の間は、言語を押すたびに出題する言語へ入れたり外したりする（最後の 1 つは外せない）
    function togglePick(id) {
        const ids = pickedIds();
        const next = ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id];
        if (next.length === 0) {
            menuMessage.textContent = '少なくとも 1 つの言語を選んでください';
            return;
        }
        select({ picked: next });
    }

    // PICK COURSES の間は、コースを押すたびに出題するコースへ入れたり外したりする（最後の 1 つは外せない）
    // 全部選ぶと ALL になり、PICK COURSES は終わる
    function toggleCourse(id) {
        const ids = courseIds(selection.course);
        const next = ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id];
        if (next.length === 0) {
            menuMessage.textContent = '少なくとも 1 つのコースを選んでください';
            return;
        }
        select({ course: next.join('+') });
    }

    // PICK COURSES を押すと複数選択に入る。もう一度押すと、1 コースの選択に戻る
    function toggleCoursePick() {
        const ids = courseIds(selection.course);
        if (selection.coursePick) select({ coursePick: false, course: ids[0] || 'all' });
        // ALL から入ったときは、先頭のコースから始める
        else select({ coursePick: true, course: ids[0] || availableCourses(activeLangData())[1] || 'all' });
    }

    function renderMenu() {
        const lang = activeLangData();
        const mixForced = MIX_ONLY_MODES.includes(selection.mode);
        const picking = activeLang() === PICK_ID;

        // 言語（先頭は、全言語から出題する言語横断）
        const langBox = $('lang-selector');
        langBox.textContent = '';
        langBox.classList.toggle('lang-locked', mixForced);
        langBox.appendChild(makeLangRow('CROSS-LANGUAGE', [Codtec.get(Codtec.MIX_ID), { id: PICK_ID, name: 'PICK LANGS' }]));
        if (mixForced) $('lang-note').textContent = `${getMode(selection.mode).label} は、問題切れを防ぐために全言語・全コースから出題します`;
        else if (picking) $('lang-note').textContent = `${pickedIds().length} 言語を選択中。言語を押すと、出題する言語に入れたり外したりできます`;
        else $('lang-note').textContent = '';
        Codtec.GROUPS.forEach(group => {
            const members = Codtec.languages.filter(l => l.group === group.id);
            if (members.length === 0) return;
            langBox.appendChild(makeLangRow(group.label, members));
        });
        const totalWords = Codtec.languages.reduce((n, l) => n + l.total, 0);
        $('lang-count').textContent = `(${Codtec.languages.length} 言語 / ${totalWords} 問)`;

        // コース
        const courseBox = $('course-selector');
        courseBox.textContent = '';
        courseBox.classList.toggle('lang-locked', mixForced);
        const chosen = courseIds(activeCourse());
        const pickingCourse = !mixForced && selection.coursePick;
        availableCourses(lang).forEach(id => {
            const count = id === 'all' ? lang.total : lang.sets[id].length;
            const active = id === 'all' ? chosen.length === 0 : chosen.includes(id);
            const onClick = id !== 'all' && selection.coursePick ? () => toggleCourse(id) : () => select({ course: id });
            courseBox.appendChild(makeChip(courseLabel(id), count, active, onClick, id === 'all' ? null : id));
            // ALL の次に、複数選択に入るための PICK COURSES を置く
            if (id === 'all') courseBox.appendChild(makeChip('PICK COURSES', null, pickingCourse, toggleCoursePick));
        });
        if (pickingCourse) $('course-desc').textContent = `${chosen.length} コースを選択中（${Codtec.getPool(lang, activeCourse()).length} 問）。コースを押すと、出題するコースに入れたり外したりできます`;
        else if (chosen.length === 0) $('course-desc').textContent = 'すべてのコースからまとめて出題';
        else $('course-desc').textContent = Codtec.COURSES.find(c => c.id === chosen[0]).desc;

        // モード
        const modeBox = $('mode-selector');
        modeBox.textContent = '';
        MODES.forEach((m, i) => {
            // 7 つを 1 行に収めるため、ボタンには短い名前を書く（正式な名前は下の説明と結果画面に出る）
            const chip = makeChip(`${i + 1}. ${m.short}`, null, m.id === selection.mode, () => select({ mode: m.id }), 'mode');
            chip.title = m.label;
            chip.style.setProperty('--course', m.color);
            modeBox.appendChild(chip);
        });
        const mode = getMode(selection.mode);
        $('mode-desc').textContent = `${mode.label}: ${mode.desc}`;

        // 入力のしかた
        const inputBox = $('input-selector');
        inputBox.textContent = '';
        INPUTS.forEach(input => {
            inputBox.appendChild(makeChip(input.label, null, input.id === selection.input, () => select({ input: input.id })));
        });
        $('input-desc').textContent = INPUTS.find(i => i.id === selection.input).desc;

        // CUSTOM のときだけルールの入力欄を出す
        const isCustom = mode.id === 'custom';
        customPanel.hidden = !isCustom;
        if (isCustom) {
            Object.keys(CUSTOM_MAX).forEach(key => {
                const input = $(`custom-${key}`);
                if (document.activeElement !== input) input.value = selection.custom[key];
            });
            $('custom-summary').textContent = `RULE: ${ruleSummary(normalizeRules(selection.custom))}`;
        }

        const best = readBest({ ...selection, lang: recordLang(), course: activeCourse() });
        if (isCustom) $('best-display').textContent = 'BEST: N/A';
        else $('best-display').textContent = best === null ? 'BEST: ---' : `BEST: ${formatScore(mode, best)}`;
    }

    // CUSTOM の入力欄が変わったら、設定を保存して説明を更新する
    function onCustomInput() {
        const custom = {};
        Object.keys(CUSTOM_MAX).forEach(key => {
            custom[key] = clampRule(key, $(`custom-${key}`).value);
        });
        selection.custom = custom;
        store.set('codtec_selection', JSON.stringify(selection));
        $('custom-summary').textContent = `RULE: ${ruleSummary(normalizeRules(custom))}`;
    }

    function select(change) {
        // PICK LANGS をもう一度押したら、1 言語の選択に戻る
        if (change.lang === PICK_ID && selection.lang === PICK_ID) change = { lang: pickedIds()[0] };
        const prevLang = selection.lang;
        selection = { ...selection, ...change };
        // PICK LANGS に入ったとき、まだ何も選ばれていなければ直前の言語から始める
        if (selection.lang === PICK_ID && pickedIds().length === 0) {
            selection.picked = [Codtec.languages.some(l => l.id === prevLang) ? prevLang : Codtec.languages[0].id];
        }
        fixCourse();
        store.set('codtec_selection', JSON.stringify(selection));
        menuMessage.textContent = '';
        renderMenu();
    }

    // コースの選択を、いまの言語に合うように直す。PICK COURSES は、ALL になったら終わり、複数選ばれていれば入る
    function fixCourse() {
        selection.course = normalizeCourse(activeLangData(), selection.course);
        const count = courseIds(selection.course).length;
        selection.coursePick = count > 1 || (count === 1 && selection.coursePick === true);
    }

    function step(list, current, delta) {
        const i = list.indexOf(current);
        return list[(i + delta + list.length) % list.length];
    }

    function goToMenu(message) {
        stopTimers();
        bgFx.stop();
        setAlerts();
        game = null;
        phase = 'menu';
        pauseOverlay.hidden = true;
        gameScreen.classList.remove('paused');
        hideToast();
        renderMenu();
        menuMessage.textContent = message || '';
        show('menu');
    }

    // 演出を出すモード。この 2 つだけ、進むにつれて背景がワープし（PLAIN 以外）、
    // 残り時間の警告と、時間切れ・失敗のシステム停止の演出が出る
    const FX_MODES = ['marathon', 'sudden-death'];
    const hasFx = () => Boolean(game) && FX_MODES.includes(game.mode.id);

    // --- 画面全体の演出（body に付けるクラスで切り替える。見た目は codtec.css） ---
    //   danger      : 持ち時間が残り少ない（DANGER_SECONDS 秒以下）
    //   critical    : さらに少ない（CRITICAL_SECONDS 秒以下）
    //   system-halt : 時間切れ・ミスの上限で終わった瞬間の、システムが止まる演出
    //   system-down : そのあとの結果画面（赤く沈んだまま）
    const DANGER_SECONDS = 10;
    const CRITICAL_SECONDS = 5;
    const ALERT_CLASSES = ['danger', 'critical', 'system-halt', 'system-down'];

    function setAlerts(...names) {
        ALERT_CLASSES.forEach(name => document.body.classList.toggle(name, names.includes(name)));
    }

    // 残り時間に合わせて、警告の強さを切り替える
    function updateDanger(remaining) {
        if (remaining <= CRITICAL_SECONDS) setAlerts('danger', 'critical');
        else if (remaining <= DANGER_SECONDS) setAlerts('danger');
        else setAlerts();
    }

    // --- ゲームの進行 ---

    const bgFx = window.CodtecBg || { start() {}, setLevel() {}, pause() {}, resume() {}, stop() {} };

    function stopTimers() {
        clearInterval(timerInterval);
        clearTimeout(countdownTimeout);
        timerInterval = null;
        countdownTimeout = null;
    }

    function shuffle(items) {
        const a = items.slice();
        for (let i = a.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
    }

    function startGame() {
        const langData = activeLangData();
        const pool = Codtec.getPool(langData, activeCourse());
        if (pool.length === 0) return;
        if (document.activeElement) document.activeElement.blur();

        stopTimers();
        bgFx.stop();
        setAlerts();
        game = {
            sel: { ...selection, lang: recordLang(), course: activeCourse() }, // 記録には、実際に出題した言語とコースを使う
            langData,
            mixed: langData.id === Codtec.MIX_ID || langData.id === PICK_ID,
            mode: getMode(selection.mode),
            rules: normalizeRules(selection.mode === 'custom' ? selection.custom : getMode(selection.mode).rules),
            dead: false,     // ミスの上限で終わったか
            penaltyTotal: 0, // ミスで減った持ち時間の合計（秒）
            bonusTotal: 0,   // クリアして増えた持ち時間の合計（秒）
            editor: selection.input === 'editor',
            inputName: INPUTS.find(i => i.id === selection.input).short || '',
            typer: CodtecTyping.createTyper(), // 打鍵の判定（typing.js）
            pool,
            bag: [],
            target: null,
            spans: [],
            wordIdx: 0,
            charIdx: 0,
            missCount: 0,
            wordMiss: 0,     // いまの問題でのミス回数
            history: [],     // 振り返り用: { item, misses, done }
            totalTyped: 0,
            elapsedMs: 0,    // 一時停止までに経過した時間
            segmentStart: 0, // 再開した時刻
        };
        pauseOverlay.hidden = true;
        gameScreen.classList.remove('paused');
        setLayout(game.editor);
        // 知らせを出す場所を空ける（エディタでは、ステータスバーのタイマーの上に重ねて出すので要らない）
        gameScreen.classList.toggle('has-toast', Boolean(game.mode.milestone) && !game.editor);
        hideToast();
        noteDisplay.textContent = '';
        noteDisplay.className = '';
        infoDisplay.textContent = `${game.langData.name} / ${courseLabel(game.sel.course)}`;
        show('game');
        if (game.editor) fitEditorHeight();
        runCountdown(3);
    }

    function runCountdown(count) {
        phase = 'countdown';
        if (game.editor) renderEditorCountdown(count);
        wordDisplay.className = 'countdown';
        wordDisplay.style.fontSize = '';
        wordDisplay.removeAttribute('data-course');
        courseTag.textContent = '';
        wordDisplay.textContent = count > 0 ? String(count) : 'GO!';
        timerDisplay.className = '';
        timerDisplay.textContent = game.editor ? 'READY' : 'READY...';
        countdownTimeout = setTimeout(() => {
            if (count > 0) runCountdown(count - 1);
            else beginPlay();
        }, COUNTDOWN_STEP_MS);
    }

    function beginPlay() {
        phase = 'playing';
        wordDisplay.className = '';
        if (hasFx()) bgFx.start();
        setNextWord();
        game.segmentStart = performance.now();
        timerInterval = setInterval(updateTimer, 30);
        updateTimer();
    }

    function elapsedSeconds() {
        const running = phase === 'playing' ? performance.now() - game.segmentStart : 0;
        return (game.elapsedMs + running) / 1000;
    }

    // 同じ問題が続かないよう、山札を切って上から順に出す
    function drawWord() {
        if (game.bag.length === 0) {
            game.bag = shuffle(game.pool);
            const last = game.bag[game.bag.length - 1];
            if (game.target && last.text === game.target.text && game.bag.length > 1) {
                [game.bag[0], game.bag[game.bag.length - 1]] = [last, game.bag[0]];
            }
        }
        return game.bag.pop();
    }

    // 問題文の文字サイズを、1 行に収まる範囲でできるだけ大きくする
    const WORD_SIZE_MIN = 20;
    const WORD_SIZE_MAX = 54;
    const CHAR_WIDTH_RATIO = 0.62; // 等幅フォントの 1 文字の幅 ÷ 文字サイズ（少し余裕を見た値）

    function fitWordSize() {
        if (!game || !game.target) return;
        const width = wordDisplay.clientWidth || 800;
        const size = Math.floor(width / (game.target.text.length * CHAR_WIDTH_RATIO));
        wordDisplay.style.fontSize = `${Math.min(WORD_SIZE_MAX, Math.max(WORD_SIZE_MIN, size))}px`;
    }

    function setNextWord() {
        game.target = drawWord();
        game.wordMiss = 0;
        CodtecTyping.load(game.typer, game.target, game.editor);
        updateProgress();
        if (game.editor) {
            renderEditor(game.target);
            return;
        }

        // コースごとに文字色を変える
        wordDisplay.dataset.course = game.target.course;
        courseTag.dataset.course = game.target.course;
        courseTag.textContent = game.mixed
            ? `${langName(game.target.lang)} / ${courseLabel(game.target.course)}`
            : courseLabel(game.target.course);

        wordDisplay.textContent = '';
        fitWordSize();
        game.spans = Array.from(game.target.text, (ch, i) => {
            const span = document.createElement('span');
            span.textContent = ch;
            if (i === 0) span.className = 'current';
            wordDisplay.appendChild(span);
            return span;
        });
        noteDisplay.className = '';
        noteDisplay.textContent = game.target.note ? `# ${game.target.note}` : '';
    }

    function updateProgress() {
        const { rules } = game;
        if (game.editor) {
            updateEditorStatus();
            return;
        }
        const parts = [game.langData.name];
        if (game.editor) parts.push(game.inputName);
        parts.push(rules.words
            ? `PROGRESS: ${Math.min(game.wordIdx + 1, rules.words)} / ${rules.words}`
            : `WORDS CLEARED: ${game.wordIdx}`);
        if (rules.lives > 1) parts.push(`LIVES: ${Math.max(0, rules.lives - game.missCount)}`);
        infoDisplay.textContent = parts.join(' | ');
    }

    // --- エディタ画面（EDITOR のとき） ---

    // NORMAL と EDITOR で、一時停止のボタン・タイマー・知らせ・解説の欄の置き場所を入れ替える
    function setLayout(editor) {
        gameScreen.classList.toggle('editor-mode', editor);
        editorBox.hidden = !editor;
        if (editor) {
            $('ed-tab-slot').appendChild(pauseBtn);
            $('ed-timer-slot').append(toast, timerDisplay); // 知らせはタイマーのすぐ上に出す
            $('ed-panel').appendChild(noteDisplay);
        } else {
            gameScreen.querySelector('.game-header').appendChild(pauseBtn);
            wordDisplay.after(noteDisplay, timerDisplay, toast); // もとの並びに戻す
        }
    }

    const langOf = item => Codtec.get(item.lang);

    // 字下げ depth 段ぶんの文字列。字下げの幅は言語の定義（indent）で決まる
    function indentText(lang, depth) {
        return lang.indent === 'tab' ? '\t'.repeat(depth) : ' '.repeat(lang.indent * depth);
    }

    // 問題を、エディタに出す行に分ける。1 行目は解説（その言語のコメントの形）、続いて問題文、
    // 問題文が開き括弧で終わるなら閉じ括弧だけの行、最後にファイル末尾の空の行を置く。
    //   code の行は、問題文の from 文字目から to 文字目の手前まで（to は改行の位置の空白、または末尾）
    function editorRows(item) {
        const lang = langOf(item);
        const rows = [];
        if (item.note) rows.push({ kind: 'comment', text: `${lang.comment[0]}${item.note}${lang.comment[1]}` });
        let from = 0;
        let depth = 0;
        (item.breaks || []).forEach(b => {
            rows.push({ kind: 'code', indent: indentText(lang, depth), from, to: b.at });
            from = b.at + 1;
            depth = b.depth;
        });
        rows.push({ kind: 'code', indent: indentText(lang, depth), from, to: item.text.length });
        const closer = CodtecTyping.trailingCloser(item);
        if (closer) rows.push({ kind: 'closer', indent: indentText(lang, depth), text: closer });
        rows.push({ kind: 'blank' });
        return rows;
    }

    // 行番号つきの 1 行を作る
    function makeEditorRow(no) {
        const el = document.createElement('div');
        el.className = 'ed-row';
        const ln = document.createElement('span');
        ln.className = 'ed-ln';
        ln.textContent = no;
        const line = document.createElement('span');
        line.className = 'ed-line';
        el.append(ln, line);
        return { el, line };
    }

    function makeIndent(text) {
        const span = document.createElement('span');
        span.className = 'ed-indent';
        span.textContent = text;
        return span;
    }

    // 問題を 1 つ、空のエディタに出す（行番号は 1 から）
    function renderEditor(item) {
        const lang = langOf(item);
        const tab = $('ed-tab-name');
        tab.textContent = `${courseLabel(item.course).toLowerCase()}.${lang.ext}`;
        tab.parentElement.dataset.course = item.course; // タブの文字と上の線を、コースの色にする

        const states = game.typer.states;
        game.spans = new Array(item.text.length);
        game.spanRows = new Array(item.text.length);
        edCode.textContent = '';
        edCode.dataset.course = item.course;
        editorRows(item).forEach((row, n) => {
            const { el, line } = makeEditorRow(n + 1);
            if (row.kind === 'comment') {
                line.classList.add('ed-comment');
                line.textContent = row.text;
            } else if (row.kind === 'closer') {
                // 次の行に自動で出す閉じ括弧（打たなくてよい）
                if (row.indent) line.appendChild(makeIndent(row.indent));
                const span = document.createElement('span');
                span.className = 'auto';
                span.textContent = row.text;
                line.appendChild(span);
            } else if (row.kind === 'code') {
                if (row.indent) line.appendChild(makeIndent(row.indent));
                for (let i = row.from; i < row.to; i++) {
                    const span = document.createElement('span');
                    span.textContent = item.text[i];
                    span.className = states[i];
                    line.appendChild(span);
                    game.spans[i] = span;
                    game.spanRows[i] = el;
                }
                // 改行の位置（text の中の空白）。画面には出さないが、打鍵の判定と位置をそろえるために置く
                if (row.to < item.text.length) {
                    const brk = document.createElement('span');
                    brk.dataset.break = '';
                    line.appendChild(brk);
                    game.spans[row.to] = brk;
                    game.spanRows[row.to] = el;
                }
            }
            edCode.appendChild(el);
        });
        // 念のため: 測った高さに収まっていなければ、測り直す（画面の大きさが変わった直後など）
        if (edCode.scrollHeight > edCode.clientHeight + 1) {
            Object.keys(editorHeights).forEach(key => delete editorHeights[key]);
            fitEditorHeight();
        }
        markActiveRow();
        noteDisplay.className = '';
        noteDisplay.textContent = '';
    }

    // 次に打つ文字がある行を、VS Code の現在行のように薄く強調する
    function markActiveRow() {
        const prev = edCode.querySelector('.ed-row.active');
        const row = game.spanRows && game.spanRows[game.typer.charIdx];
        if (prev && prev !== row) prev.classList.remove('active');
        if (row) row.classList.add('active');
    }

    // 3 カウントの間は、空のエディタに数字を大きく出す
    function renderEditorCountdown(count) {
        const tab = $('ed-tab-name');
        tab.textContent = 'untitled';
        tab.parentElement.removeAttribute('data-course');
        edCode.textContent = '';
        edCode.removeAttribute('data-course');
        const box = document.createElement('div');
        box.className = 'ed-countdown';
        box.textContent = count > 0 ? String(count) : 'GO!';
        edCode.appendChild(box);
        updateEditorStatus();
    }

    // ステータスバー: 左に進み具合、右にコース名（コースの色）と言語名
    function updateEditorStatus() {
        const { rules } = game;
        const parts = [rules.words
            ? `${Math.min(game.wordIdx + 1, rules.words)} / ${rules.words}`
            : wordsText(game.wordIdx)];
        if (rules.lives > 1) parts.push(`LIVES ${Math.max(0, rules.lives - game.missCount)}`);
        $('ed-progress').textContent = parts.join('   ');
        const item = game.target;
        const course = $('ed-course');
        course.textContent = item ? courseLabel(item.course) : '';
        if (item) course.dataset.course = item.course;
        else course.removeAttribute('data-course');
        $('ed-lang').textContent = item ? langName(item.lang) : game.langData.name;
    }

    // エディタの高さを決める。全言語の全問題のうち、いちばん行数の多いもの（解説の折り返しを含む）が
    // 収まる高さに固定するので、問題によって画面が伸び縮みしない。折り返しは幅と文字の大きさで変わるので、
    // その組み合わせごとに測って覚える（画面の大きさが変わっている途中の値を、あとで使い回さないため）
    const editorHeights = {};

    function fitEditorHeight() {
        const width = edCode.clientWidth;
        if (!width) return;
        const style = getComputedStyle(edCode);
        const key = `${width}/${style.fontSize}/${style.lineHeight}`;
        if (!editorHeights[key]) editorHeights[key] = measureEditor(width);
        const { height, rows } = editorHeights[key];
        edCode.style.height = `${height + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom)}px`;
        edCode.dataset.rows = rows; // 確かめるときのための印（何行ぶんの高さか）
    }

    // 全問題を、見えない場所に実際と同じ形で並べて、いちばん高いものを測る
    function measureEditor(width) {
        const box = document.createElement('div');
        box.className = 'ed-code ed-measure';
        box.style.width = `${width}px`;
        const items = Codtec.getPool(Codtec.get(Codtec.MIX_ID), 'all');
        const blocks = items.map(item => {
            const block = document.createElement('div');
            editorRows(item).forEach((row, n) => {
                const { el, line } = makeEditorRow(n + 1);
                if (row.kind === 'comment') {
                    line.classList.add('ed-comment');
                    line.textContent = row.text;
                } else if (row.kind === 'closer') {
                    line.textContent = row.indent + row.text;
                } else if (row.kind === 'code') {
                    line.textContent = row.indent + item.text.slice(row.from, row.to);
                }
                block.appendChild(el);
            });
            box.appendChild(block);
            return block;
        });
        editorBox.appendChild(box);
        const height = blocks.reduce((max, block) => Math.max(max, block.offsetHeight), 0);
        const lineHeight = parseFloat(getComputedStyle(box).lineHeight) || 1;
        box.remove();
        return { height, rows: Math.round(height / lineHeight) };
    }

    // いまの持ち時間（秒）。1 問クリアするごとに bonus 秒ずつ増え、
    // ミスするたびに missPenalty() 秒ずつ減る
    function timeAllowed() {
        return game.rules.seconds + game.bonusTotal - game.penaltyTotal;
    }

    // cleared 問クリアした状態で、次の 1 問をクリアしたときに増える秒数
    function wordBonus(cleared = game.wordIdx) {
        const { bonus, bonusCurve } = game.rules;
        if (!bonusCurve) return bonus;
        return bonusCurve.reduce((add, step) => (cleared >= step.from ? step.add : add), bonus);
    }

    // いま 1 回ミスしたときに減る秒数。penaltyCurve があれば、クリアした問題数に応じて増える
    function missPenalty(words = game.wordIdx) {
        const { penalty, penaltyCurve } = game.rules;
        if (!penaltyCurve) return penalty;
        if (words < penaltyCurve.start) return 0;
        let seconds = penaltyCurve.base;
        for (let at = penaltyCurve.start + penaltyCurve.every; at <= words; at += penaltyCurve.every) {
            seconds += penaltyCurve.steps.find(step => at <= step.until).add;
        }
        return Math.round(Math.min(seconds, penaltyCurve.max) * 10) / 10;
    }

    // 決まった問題数をクリアするごとに、プレイの邪魔にならない短い知らせを出す
    function showMilestone() {
        const every = game.mode.milestone;
        if (!every || game.wordIdx === 0 || game.wordIdx % every !== 0) return;
        // この区切りで、増える時間やミスのペナルティが変わったら、その値も知らせる
        const parts = [`${game.wordIdx} WORDS`];
        const bonusChanged = wordBonus() !== wordBonus(game.wordIdx - 1);
        const penaltyUp = missPenalty() > missPenalty(game.wordIdx - 1);
        if (bonusChanged) parts.push(`BONUS +${wordBonus(game.wordIdx - 1)}s -> +${wordBonus()}s`);
        if (penaltyUp) parts.push(`MISS PENALTY -${missPenalty().toFixed(1)}s`);
        showToast(
            parts.length > 1 ? parts.join('  |  ') : `${game.wordIdx} WORDS CLEARED`,
            bonusChanged || penaltyUp ? 'warn' : ''
        );
    }

    let toastTimer = null;

    function showToast(text, kind) {
        toast.textContent = text;
        toast.className = 'toast';
        void toast.offsetWidth; // アニメーションをやり直すための再描画
        toast.className = `toast show ${kind}`;
        // アニメーションを出さない設定でも消えるよう、時間でも片づける
        clearTimeout(toastTimer);
        toastTimer = setTimeout(hideToast, 2700);
    }

    function hideToast() {
        clearTimeout(toastTimer);
        toast.className = 'toast';
        toast.textContent = '';
    }

    function updateTimer() {
        const elapsed = elapsedSeconds();
        if (game.rules.seconds) {
            const remaining = Math.max(0, timeAllowed() - elapsed);
            timerDisplay.textContent = game.editor ? `REMAINING ${remaining.toFixed(2)}s` : `REMAINING: ${remaining.toFixed(2)}s`;
            if (phase === 'playing' && hasFx()) updateDanger(remaining);
            if (remaining <= 0 && phase === 'playing') showEnding('timeup');
        } else {
            timerDisplay.textContent = game.editor ? `TIME ${elapsed.toFixed(2)}s` : `TIME: ${elapsed.toFixed(2)}s`;
        }
    }

    // --- 一時停止 ---

    function pauseGame() {
        if (phase !== 'playing') return;
        game.elapsedMs += performance.now() - game.segmentStart;
        phase = 'paused';
        clearInterval(timerInterval);
        timerInterval = null;
        updateTimer();
        pauseOverlay.hidden = false; // 問題文はオーバーレイで隠れる
        bgFx.pause();
        setAlerts(); // 一時停止の間は警告を出さない（再開するとタイマーが付け直す）
        gameScreen.classList.add('paused');
    }

    function resumeGame() {
        if (phase !== 'paused') return;
        bgFx.resume();
        pauseOverlay.hidden = true;
        gameScreen.classList.remove('paused');
        phase = 'playing';
        game.segmentStart = performance.now();
        timerInterval = setInterval(updateTimer, 30);
    }

    function abortGame() {
        goToMenu('^C  MISSION ABORTED');
    }

    // --- 入力 ---

    function handleTyping(e) {
        // 日本語入力がオンだと文字が届かないので知らせる
        if (e.isComposing || e.key === 'Process' || e.keyCode === 229) {
            noteDisplay.className = 'warn';
            noteDisplay.textContent = '日本語入力（IME）をオフにしてください';
            return;
        }
        if (e.key.length !== 1) return;
        const altGraph = e.getModifierState && e.getModifierState('AltGraph');
        if ((e.ctrlKey || e.metaKey || e.altKey) && !altGraph) return;

        e.preventDefault(); // スペースでのスクロールやクイック検索を防ぐ

        const t = game.typer;
        const at = t.charIdx;
        const result = CodtecTyping.press(t, e.key);
        if (result === 'forgiven' || result === 'ignored') return;

        if (result === 'miss') {
            const span = game.spans[at];
            game.missCount++;
            game.wordMiss++;
            span.className = 'current';
            void span.offsetWidth; // アニメーションをやり直すための再描画
            span.className = 'current miss';
            if (game.rules.lives && game.missCount >= game.rules.lives) showEnding('dead');
            else {
                const lost = missPenalty();
                if (lost > 0) {
                    game.penaltyTotal += lost;
                    flashTimer('penalty');
                }
                updateProgress();
            }
            return;
        }

        // 正しいキー。打った文字から、次に打つ文字（または最後）までの見た目を書き換える
        game.totalTyped++;
        const last = Math.min(t.charIdx, t.text.length - 1);
        for (let i = at; i <= last; i++) game.spans[i].className = t.states[i];
        // 自動で入った閉じ側は、この先の位置にもある
        t.auto.forEach(i => { if (i > last) game.spans[i].className = t.states[i]; });
        if (game.editor) markActiveRow();

        if (result === 'hit') return;
        game.history.push({ item: game.target, misses: game.wordMiss, done: true });
        const gained = wordBonus();
        game.bonusTotal += gained;
        game.wordIdx++;
        bgFx.setLevel(game.wordIdx);
        if (gained > 0) flashBonus();
        showMilestone();
        if (game.rules.words && game.wordIdx >= game.rules.words) showEnding('finish');
        else setNextWord();
    }

    // 持ち時間が増えたことを、タイマーの色で一瞬知らせる
    function flashBonus() {
        flashTimer('bonus');
    }

    // 持ち時間が増えた（bonus）・減った（penalty）ことを、タイマーの色で一瞬知らせる
    function flashTimer(kind) {
        timerDisplay.className = kind;
        setTimeout(() => {
            if (timerDisplay.className === kind) timerDisplay.className = '';
        }, 400);
    }

    // ゲームが終わったとき: 最後の問題文を見せたまま終了の表示を出し、少し置いてから結果へ進む
    //   finish … 決めた問題数を打ち切った / timeup … 持ち時間がなくなった / dead … ミスの上限に達した
    function showEnding(kind) {
        const ending = ENDINGS[kind];
        game.elapsedMs += performance.now() - game.segmentStart; // 表示している間は時間を進めない
        game.dead = kind === 'dead';
        game.endKind = kind;
        phase = 'ending';
        clearInterval(timerInterval);
        timerInterval = null;
        updateProgress();
        // 演出を出すモードでは、時間切れとミスの上限で、画面が赤くなってシステムが止まる演出を出す
        if (kind !== 'finish' && hasFx()) { setAlerts('system-halt'); bgFx.pause(); }
        else setAlerts();
        timerDisplay.className = `ending ${kind}`;
        timerDisplay.textContent = ending.title;
        noteDisplay.className = kind === 'dead' ? 'warn' : 'ending-note';
        noteDisplay.textContent = ending.note;
        countdownTimeout = setTimeout(finishGame, ending.ms);
    }

    // ウィンドウの幅が変わったら、問題文の大きさを合わせ直す
    // エディタでは、幅が変わると解説の折り返しが変わるので、エディタの高さを測り直す
    // （全問題を測るので、幅が落ち着いてから 1 回だけ行う）
    let resizeTimer = null;
    window.addEventListener('resize', () => {
        if (!game || !['countdown', 'playing', 'paused', 'ending'].includes(phase)) return;
        if (!game.editor) {
            if (phase !== 'countdown') fitWordSize();
            return;
        }
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
            if (game && game.editor && !gameScreen.hidden) fitEditorHeight();
        }, 150);
    });

    window.addEventListener('keydown', e => {
        const key = e.key.toLowerCase();

        // Ctrl+C: カウントダウン中・プレイ中・一時停止中のどこからでも即座に中断
        if (e.ctrlKey && key === 'c' && ['countdown', 'playing', 'paused', 'ending'].includes(phase)) {
            e.preventDefault();
            abortGame();
            return;
        }

        switch (phase) {
            case 'menu':
                handleMenuKey(e);
                break;
            case 'countdown':
                if (e.key === 'Escape') goToMenu();
                break;
            case 'playing':
                if (e.key === 'Escape') pauseGame();
                // エディタでは、改行の位置で Enter や Tab を打つ人がいるので、ボタンの操作やフォーカスの移動に使わせない
                else if (game.editor && (e.key === 'Enter' || e.key === 'Tab')) e.preventDefault();
                else handleTyping(e);
                break;
            case 'paused':
                if (e.ctrlKey || e.metaKey || e.altKey) break;
                if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); resumeGame(); }
                else if (key === 'r') startGame();
                else if (key === 'q') goToMenu();
                break;
            case 'result':
                if (e.key === 'Enter') { e.preventDefault(); startGame(); }
                else if (e.key === 'Escape') goToMenu();
                break;
        }
    });

    function handleMenuKey(e) {
        if (e.ctrlKey || e.metaKey || e.altKey) return;

        // CUSTOM の入力欄にいる間は、数字や矢印を入力欄に任せる
        if (e.target instanceof HTMLInputElement) {
            if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); startGame(); }
            else if (e.key === 'Escape') e.target.blur();
            return;
        }

        const lang = activeLangData();
        // 矢印キーはコースを 1 つずつ切り替える。PICK COURSES の間に押すと、先頭のコースから数えて 1 コースの選択に戻る
        const courseCursor = courseIds(selection.course)[0] || 'all';
        const langIds = [Codtec.MIX_ID, PICK_ID, ...Codtec.GROUPS.flatMap(g => Codtec.languages.filter(l => l.group === g.id).map(l => l.id))];

        if (e.key === 'Enter') { e.preventDefault(); startGame(); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); select({ lang: step(langIds, selection.lang, 1) }); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); select({ lang: step(langIds, selection.lang, -1) }); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); select({ coursePick: false, course: step(availableCourses(lang), courseCursor, 1) }); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); select({ coursePick: false, course: step(availableCourses(lang), courseCursor, -1) }); }
        else if (/^[1-9]$/.test(e.key) && MODES[Number(e.key) - 1]) select({ mode: MODES[Number(e.key) - 1].id });
        else if (e.key.toLowerCase() === 'e') select({ input: step(INPUTS.map(i => i.id), selection.input, 1) }); // E を押すたびに次の入力のしかたへ
    }

    // 別のタブやウィンドウに移ったら自動で一時停止する
    window.addEventListener('blur', pauseGame);
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) pauseGame();
    });

    $('pause-btn').addEventListener('click', e => {
        e.currentTarget.blur();
        pauseGame();
    });
    pauseOverlay.addEventListener('click', e => {
        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        btn.blur();
        if (btn.dataset.action === 'resume') resumeGame();
        else if (btn.dataset.action === 'restart') startGame();
        else goToMenu();
    });
    startBtn.addEventListener('click', startGame);
    customPanel.addEventListener('input', onCustomInput);

    // --- 結果 ---

    const X_LOGO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>';

    function finishGame() {
        const g = game;
        let finalTime = elapsedSeconds();
        if (g.rules.seconds) finalTime = Math.min(finalTime, timeAllowed());
        phase = 'result';
        stopTimers();
        bgFx.pause(); // 結果画面では、最後の見た目のまま動きを止める
        setAlerts(...(g.endKind && g.endKind !== 'finish' && FX_MODES.includes(g.mode.id) ? ['system-down'] : []));

        // 打ちかけで終わった問題も振り返りに入れる
        const unfinished = g.target && g.typer.charIdx < g.target.text.length && (g.typer.charIdx > 0 || g.wordMiss > 0);
        if (unfinished) g.history.push({ item: g.target, misses: g.wordMiss, done: false });

        const kpm = finalTime > 0 ? ((g.totalTyped / finalTime) * 60).toFixed(1) : '0.0';
        const attempts = g.totalTyped + g.missCount;
        const accuracy = attempts > 0 ? ((g.totalTyped / attempts) * 100).toFixed(1) : '0.0';

        const score = g.mode.score === 'time' ? finalTime : g.wordIdx;
        const tracked = g.mode.score !== 'none';
        const scoreText = tracked
            ? formatScore(g.mode, score)
            : `${wordsText(g.wordIdx)} / ${finalTime.toFixed(2)}s`;

        // ハイスコア（CUSTOM はルールが毎回違うので保存しない）
        let isNewRecord = false;
        let bestText = `RULE: ${ruleSummary(g.rules)}`;
        if (tracked) {
            const prevBest = readBest(g.sel);
            isNewRecord = prevBest === null || (g.mode.score === 'time' ? score < prevBest : score > prevBest);
            if (g.mode.score === 'words' && score === 0) isNewRecord = false; // 1 問も打てなかったときは記録にしない
            if (isNewRecord) store.set(bestKey(g.sel), String(score));
            bestText = isNewRecord
                ? (prevBest === null ? 'NEW RECORD!' : `NEW RECORD!  (前回のベスト: ${formatScore(g.mode, prevBest)})`)
                : (prevBest === null ? 'BEST: ---' : `BEST: ${formatScore(g.mode, prevBest)}`);
        }
        const modeText = tracked ? g.mode.short : `${g.mode.short} (${ruleSummary(g.rules)})`;

        // PICK LANGS のときは、選んだ言語の名前も並べる
        const baseName = g.langData.id === PICK_ID
            ? `${g.langData.name}: ${g.langData.members.map(langName).join(', ')}`
            : g.langData.name;
        const langText = g.sel.course === 'all' ? baseName : `${baseName} (${courseLabel(g.sel.course)})`;

        // X にシェアする文面。画面と同じ呼び名（モード名・コース名・終わり方）で書く
        // 複数の言語から出題されたときは、いちばん多く出た言語の名前に「+N」を付ける
        // （N は、ほかに出題された言語の数。同数なら、メニューで先に並ぶ言語を書く）
        const langCounts = {};
        g.history.forEach(entry => { langCounts[entry.item.lang] = (langCounts[entry.item.lang] || 0) + 1; });
        const playedLangs = Codtec.languages.map(l => l.id).filter(id => langCounts[id]);
        let shareBase = g.langData.name;
        if (playedLangs.length > 0) {
            const top = playedLangs.reduce((best, id) => (langCounts[id] > langCounts[best] ? id : best));
            shareBase = playedLangs.length > 1 ? `${langName(top)} +${playedLangs.length - 1}` : langName(top);
        }
        // 実際に出題されたコースを、略称で並べる（1 つでも略称。全コースが出たら ALL）
        const playedIds = new Set(g.history.map(entry => entry.item.course));
        const played = Codtec.COURSES.filter(c => playedIds.has(c.id));
        // 1 問も記録がないときは、選んだコースを書く
        const selectedIds = courseIds(g.sel.course);
        let shareCourse = selectedIds.length > 0
            ? Codtec.COURSES.filter(c => selectedIds.includes(c.id)).map(c => c.short).join('/')
            : 'ALL';
        if (played.length === Codtec.COURSES.length) shareCourse = 'ALL';
        else if (played.length > 0) shareCourse = played.map(c => c.short).join('/');
        const errLog = g.missCount === 0
            ? 'no errors detected.'
            : `${g.missCount} ${g.missCount === 1 ? 'case' : 'cases'} detected.`;
        const exitText = g.endKind ? ENDINGS[g.endKind].title.replace('!', '') : 'FINISH';

        // X の上限（280 文字。URL は 23 文字と数えられる）を超えるときは、決めた順に行を省く
        // MODE（入力のしかたを含む）と RESULT は、記録の区別に要るので最後まで残す
        // 全言語・全コースから出すと決まっているモードでは、言語とコースの行を書かない
        // 代わりに、時間切れまで生き残った長さを書く
        const fixedPool = MIX_ONLY_MODES.includes(g.mode.id);
        const minutes = Math.floor(finalTime / 60);
        const survived = minutes > 0 ? `${minutes}m ${Math.floor(finalTime % 60)}s` : `${Math.floor(finalTime)}s`;
        // 入力のしかたは MODE の行に付ける（NORMAL のときは何も付けない）
        const shareMode = g.editor ? `${modeText} / ${g.inputName}` : modeText;
        const shareLines = [
            { key: 'head', text: '[CODTEC_REPORT]' },
            ...(fixedPool ? [] : [{ key: 'lang', text: `>> LANG: ${shareBase}` }, { key: 'course', text: `>> COURSE: ${shareCourse}` }]),
            { key: 'mode', text: `>> MODE: ${shareMode}` },
            { key: 'result', text: `>> RESULT: ${scoreText}${isNewRecord ? ' [NEW]' : ''}` },
            ...(fixedPool ? [{ key: 'time', text: `>> TIME: ${survived}` }] : []),
            { key: 'kpm', text: `>> KPM: ${kpm} / ACC: ${accuracy}%` },
            { key: 'err', text: `>> ERR_LOG: ${errLog}` },
            { key: 'exit', text: `>> EXIT: ${exitText}` },
        ];
        // 省く順。EXIT、ERR_LOG、KPM / ACC の順で、それでも収まらないときだけ TIME、COURSE、LANG も省く
        const dropOrder = ['exit', 'err', 'kpm', 'time', 'course', 'lang'];
        const shareBody = () => shareLines.map(line => line.text).join('\n');
        const tweetLength = () => shareBody().length + '\n\n#codtec\n'.length + 23;
        for (const key of dropOrder) {
            if (tweetLength() <= 280) break;
            const at = shareLines.findIndex(line => line.key === key);
            if (at >= 0) shareLines.splice(at, 1);
        }
        // ハッシュタグは文面に書く。hashtags= で渡すと URL のうしろに付いてしまう
        const shareText = `${shareBody()}\n\n#codtec\n${SITE_URL}`;
        const xLink = `https://x.com/intent/post?text=${encodeURIComponent(shareText)}`;

        resultScreen.innerHTML = `
            <div class="result-title">${g.dead ? 'MISSION FAILED' : 'MISSION COMPLETE'}</div>
            <div class="result-context"></div>
            <div class="result-score" style="color: ${g.mode.color}">${scoreText}</div>
            <div class="result-best${isNewRecord ? ' new' : ''}"></div>

            <div class="result-stats">
                <div class="stat"><div class="stat-value">${kpm}</div><div class="stat-label">KPM</div></div>
                <div class="stat"><div class="stat-value">${accuracy}%</div><div class="stat-label">ACCURACY</div></div>
                <div class="stat"><div class="stat-value">${g.missCount}</div><div class="stat-label">MISSES</div></div>
            </div>

            <div class="result-actions">
                <button class="btn-gradient" type="button" data-action="retry">もう一度 <kbd>Enter</kbd></button>
                <button class="btn-gradient btn-secondary" type="button" data-action="menu">メニューへ <kbd>Esc</kbd></button>
            </div>

            <div class="review">
                <div class="review-title">REVIEW</div>
                <ol class="review-list"></ol>
            </div>

            <div class="result-links">
                <a class="share-x" href="${xLink}" target="_blank" rel="noopener noreferrer">${X_LOGO}<span>結果をシェア</span></a>
                <a class="btn-ghost" href="${FEEDBACK_URL}" target="_blank" rel="noopener noreferrer">報告を送信</a>
                <a class="btn-ghost" href="${PORTAL_URL}">ポータルに戻る</a>
            </div>
        `;
        resultScreen.querySelector('.result-context').textContent = `${langText} / ${g.mode.label}${g.editor ? ` / ${g.inputName}` : ''}`;
        resultScreen.querySelector('.result-best').textContent = bestText;
        renderReview(g.history, g.mixed);
        show('result');
    }

    // プレイした問題を、コース・ミス回数・解説つきで並べる
    function renderReview(history, mixed) {
        const box = resultScreen.querySelector('.review');
        const list = box.querySelector('.review-list');
        if (history.length === 0) {
            box.hidden = true;
            return;
        }
        history.forEach(entry => {
            const li = document.createElement('li');
            li.dataset.course = entry.item.course;

            const head = document.createElement('div');
            head.className = 'review-head';
            const tag = document.createElement('span');
            tag.className = 'course-tag';
            tag.dataset.course = entry.item.course;
            tag.textContent = courseLabel(entry.item.course);
            const code = document.createElement('code');
            code.textContent = entry.item.text;
            head.append(tag, code);
            if (mixed) {
                const lang = document.createElement('span');
                lang.className = 'review-flag review-lang';
                lang.textContent = langName(entry.item.lang);
                head.appendChild(lang);
            }

            if (!entry.done) {
                const undone = document.createElement('span');
                undone.className = 'review-flag';
                undone.textContent = '途中まで';
                head.appendChild(undone);
            }
            if (entry.misses > 0) {
                const miss = document.createElement('span');
                miss.className = 'review-flag miss';
                miss.textContent = `MISS x${entry.misses}`;
                head.appendChild(miss);
            }
            li.appendChild(head);

            if (entry.item.note) {
                const note = document.createElement('p');
                note.className = 'review-note';
                note.textContent = entry.item.note;
                li.appendChild(note);
            }
            list.appendChild(li);
        });
    }

    resultScreen.addEventListener('click', e => {
        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        if (btn.dataset.action === 'retry') startGame();
        else goToMenu();
    });

    // --- 起動：manifest に書かれた言語ファイルを順番に読み込む ---

    function loadLanguages(files, done) {
        let index = 0;
        (function next() {
            if (index >= files.length) return done();
            const name = files[index++];
            const script = document.createElement('script');
            script.src = `data/langs/${name}.js?v=${Codtec.VERSION}`;
            script.onload = next;
            script.onerror = () => {
                console.warn(`[codtec] data/langs/${name}.js を読み込めませんでした`);
                next();
            };
            document.head.appendChild(script);
        })();
    }

    function init() {
        $('version-label').textContent = `v${Codtec.VERSION}`;
        if (Codtec.languages.length === 0) {
            menuMessage.textContent = '問題データを読み込めませんでした';
            return;
        }
        try {
            const saved = JSON.parse(store.get('codtec_selection') || 'null');
            if (saved && typeof saved === 'object') selection = { ...selection, ...saved };
        } catch (e) { /* 壊れた保存データは無視する */ }
        selection.custom = { ...CUSTOM_DEFAULT, ...(selection.custom && typeof selection.custom === 'object' ? selection.custom : {}) };
        if (selection.lang !== PICK_ID && !Codtec.get(selection.lang)) selection.lang = Codtec.languages[0].id;
        selection.picked = pickedIds();
        if (selection.lang === PICK_ID && selection.picked.length === 0) selection.lang = Codtec.languages[0].id;
        if (!getMode(selection.mode)) selection.mode = MODES[0].id;
        if (OLD_INPUTS[selection.input]) selection.input = OLD_INPUTS[selection.input];
        if (!INPUTS.some(i => i.id === selection.input)) selection.input = INPUTS[0].id;
        fixCourse();

        startBtn.disabled = false;
        goToMenu();
    }

    loadLanguages(window.CODTEC_LANG_FILES || [], init);
})();
