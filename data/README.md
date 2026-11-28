# 問題データの書き方

問題は `data/langs/` 以下に、1 言語 1 ファイルで置いています。1 行が 1 問です。

## 既存の言語に問題を足す

該当するファイル（たとえば `data/langs/python.js`）を開き、足したいコースの下に 1 行書き足します。

```js
Codtec.register({
    id: 'python',          // 記録の保存に使う名前（あとから変えない）
    name: 'Python',        // 画面に出る名前
    group: 'script',       // メニューでの分類
    ext: 'py',             // エディタのタブに出す拡張子
    comment: '# ',         // エディタで解説を出すときのコメントの書き方
    indent: 4,             // エディタの字下げ 1 段の幅（省くと 4）
    words: String.raw`
@@ basics
print("Hello, world!")
n = int(input())

@@ features
squares = [x * x for x in range(10)]  ※ リスト内包表記
try:⏎→...⏎except ValueError as e:  ※ 例外を捕まえる（⏎ と → は改行の印）
`,
});
```

- `@@ コース名` の行から次の `@@` までが、そのコースの問題です。
- 行の途中に `※` を書くと、そこから後ろが解説になり、プレイ中に問題文の下に出ます。解説は省けますが、結果画面の振り返りに出るので、できるだけ付けてください。
- 空行は無視されます。行の前後の空白も取り除かれます。

### コース名

| 書く名前 | 画面の表示 | 入れる問題 |
|---|---|---|
| `basics` | BASICS | 基礎の構文 |
| `stdlib` | STDLIB | 標準ライブラリ・データ構造・組み込みの機能 |
| `features` | IDIOMS | その言語らしい書き方 |
| `advanced` | ADVANCED | 応用・上級者向け |
| `ecosystem` | LIBS | ライブラリ・各界隈の定番 |

使わないコースは書かなくてかまいません。

### 問題文の決まり

- 半角の英数字と記号だけで書きます（キーボードでそのまま打てる文字）。
- 1 問は 56 文字までです。
- 同じ言語の中で、同じ問題は 1 回だけ書けます。
- `ll` や `np` のような別名や省略形を使う問題は、それが何の別名かを解説に書きます。解説に書いてあれば、定義なしで使ってかまいません。
- `\n` などのバックスラッシュは、そのまま書けます（`String.raw` の中なので、二重にしません）。
- 次の 2 つだけは、前にバックスラッシュを付けます。

| 出したい文字 | 書き方 |
|---|---|
| `` ` ``（バッククォート） | `` \` `` |
| `${` | `\${` |

決まりに合わない行は読み込み時に除かれ、ブラウザのコンソールに警告が出ます。

### 書き方の基準

問題文は、言語ごとの標準の書き方に合わせます。空白の有無と位置、引用符の種類、演算子や区切り記号の前後、大文字小文字は、次の基準に従います。

| 言語 | 基準 |
|---|---|
| C | K&R の書き方（ポインタは `int *p`、制御文は `if (x)` と `for (…)` のあとに空白、関数呼び出しは `f(x)`） |
| C++ | C++ Core Guidelines と、clang-format の Google スタイル（参照とポインタは型に寄せる `const auto& x`、`T* p`） |
| Rust | rustfmt |
| Go | gofmt |
| Java | Google Java Style |
| Kotlin | Kotlin 公式のコーディング規約 |
| Swift | swift-format と API Design Guidelines |
| C# | .NET のコーディング規約（dotnet format の既定） |
| Dart | dart format と Effective Dart |
| Python | PEP 8（Black の整形結果に合わせる。文字列は二重引用符） |
| Ruby | RuboCop の既定（Ruby Style Guide。文字列は二重引用符のままでよい） |
| PHP | PSR-12 |
| Lua | StyLua の既定 |
| JavaScript / TypeScript | Prettier の既定（二重引用符、セミコロンあり、`{ a, b }` の内側に空白、アロー関数の引数は 1 つでも `(x) =>` と括弧で囲む） |
| HTML | HTML 標準（HTML Living Standard）の書き方（空要素は `<br>` のように末尾のスラッシュを付けない、`<!DOCTYPE html>` は大文字のまま、属性値は二重引用符） |
| CSS | Prettier の既定（`prop: value;`） |
| SQL | キーワードは大文字、テーブル名と列名は小文字のスネークケース |
| R | tidyverse style guide（代入は `<-`、演算子の前後に空白、`,` のあとに空白） |
| Haskell | 広く使われている手書きの慣習（範囲は `[1..10]`、型注釈は `x :: Int`、演算子の前後に空白） |
| Elixir | mix format |
| Shell / Linux | Google Shell Style Guide（変数は `"$var"` と引用する、条件は `[[ … ]]` を優先。ただし `[ … ]` を教える問題は残す） |
| Git | 公式ドキュメントの書き方（コマンドとオプション） |
| Docker | Dockerfile の公式のベストプラクティス（命令は大文字）と、Compose の YAML の一般的な書き方 |

- 改行は、下の「改行の印」で書きます。整形ツールなら複数行にする問題（`function add(a, b) { return a + b; }` や `.card { width: 100%; }`）も、問題文は 1 行で書き、改行する場所に印を付けます。改行のほかの空白・引用符・記号の置き方は、基準に合わせます。
- 括弧の内側の空白は、基準で入れる言語では入れ（Kotlin の `nums.map { it * 2 }`、JavaScript の `const { name, age } = user;`、Lua の `local t = { 1, 2, 3 }`）、入れない言語では入れません（C と C++ の `{1, 2, 3}`、Python の `{"name": "Alice"}`、Elixir の `%{name: "Alice"}`）。
- 次のものは例外として、そのままにしています。
  - Python の `try:⏎→...⏎except ValueError as e:`。`...` で中身を省くのは、この 1 問だけです。
  - C++ の競技プログラミング向けの問題（`ios::sync_with_stdio(false); cin.tie(nullptr);` など）。`using namespace std;` を前提にした書き方のままにしています。
  - `ll`（long long）や `np`（NumPy）のような別名。何の別名かを解説に書いてあれば、そのまま使います。

### 改行の印

複数の文やブロックを 1 問に入れるときは、問題文の改行する場所に `⏎`（改行）を、その直後に `→`（字下げ 1 段）を書きます。`→` を重ねると、そのぶん段が深くなります。

```
for x in xs:⏎→print(x)  ※ Python
if (x) {⏎→return 1;⏎}  ※ C 系
routing {⏎→get("/") {⏎→→call.respondText("ok")⏎→}⏎}  ※ 入れ子
```

- NORMAL では、`⏎` と、それに続く `→` をまとめて空白 1 つとして扱います。上の 2 問目は `if (x) { return 1; }` を打つ問題になります。56 文字の上限と重複の検査も、この 1 行の形に対して行います。
- EDITOR では、`⏎` の位置で改行と字下げが自動で入ります（Enter も空白も打たなくてよい）。字下げの幅は、言語の定義の `indent` で決まります。
- 印を付けるのは、その言語の標準の整形で改行される場所です（`{` の後ろと `}` の前にある文、Python の `:` の後ろの文、`do ... end` の中身など）。`{ a, b }` のオブジェクトや、ラムダの短い本体のように、1 行で書くのが普通の短い式には付けません。
- 改行したときに、標準の書き方では要らない区切り（`;` など）が残ってしまう問題には付けず、1 行のままにします（Kotlin の `buildString { append("a"); append("b") }`、Shell の `for f in *.txt; do echo "$f"; done` など）。
- 次の書き方は、読み込み時に警告して、その問題を除きます。
  - `→` が `⏎` の直後（または `⏎` に続く `→` の後ろ）以外にある
  - `⏎` が問題文の先頭か末尾にある、`⏎` が続いている（空の行）
  - `⏎` の前後に空白がある（字下げは空白ではなく `→` で書く）
  - 字下げが前の行より 2 段以上深い

### エディタのための定義（ext・comment・indent）

EDITOR の画面に使う項目です。どれも省けますが、`ext` と `comment` はできるだけ書いてください。

| 項目 | 書き方 | 使い道 | 省いたとき |
|---|---|---|---|
| `ext` | 英数字（`'py'`、`'rs'`、`'dockerfile'`） | タブ名「コース.拡張子」の拡張子 | `txt` |
| `comment` | 前に付ける記号だけなら文字列（`'# '`、`'// '`、`'-- '`）、後ろにも付けるなら 2 つの組（`['<!-- ', ' -->']`、`['/* ', ' */']`） | 1 行目に出す解説の、コメントの形 | 解説の頭に `※ ` を付けて出す（Codtec 独自の書き方。JSON のようにコメントのない言語のため） |
| `indent` | 1〜8 の数（空白の数）か `'tab'` | 改行の印の後ろの、字下げ 1 段の幅 | 4 |

字下げの幅は、言語の標準に合わせています。JavaScript・TypeScript・HTML・CSS・Ruby・Dart・Elixir・Haskell・R・Shell は 2、Go は `'tab'`、ほかは 4 です。

## 言語を足す

1. `data/langs/` に新しいファイルを作り、上の形で `Codtec.register()` を書きます。`ext`・`comment`・`indent` も書きます。
2. `data/manifest.js` の一覧に、ファイル名（`.js` を除いた部分）を 1 行足します。

`group` に書ける名前は `systems`、`app`、`script`、`web`、`data`、`tools` です。分類そのものを増やすときは `data/registry.js` の `GROUPS` に足します。

## 検査する

```bash
node tools/validate.mjs
```

言語ごとの拡張子・問題数・改行の印がある問題の数と、決まりに合わない行の一覧が出ます。
