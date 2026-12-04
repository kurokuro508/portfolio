/* =========================================================
   スクロールで「フェードインアップ」（下から少し上がりながら、透明から表示）

   使い方：まとめて表示したい要素（まとまり）に data-reveal をつけるだけ
     <div class="about__vision" data-reveal> … </div>
   ・data-reveal をつけた要素の中身は、全部いっしょに動く
   ・画面の下から 15% 入ったところで動き始める
   ・上に戻ったときは、見えている間は表示したまま。画面の下へ完全に出たら、見えない所で「表示前」に戻す
     → 下へスクロールして入るたびに、もう一度動く（REPLAY を false にすると、1回だけ）
   ・同時に画面に入ったまとまりは、上の行から、同じ行なら左から、0.08 秒ずつ遅らせて出す
   ・動く距離・時間・イージングは css/style.css の「フェードインアップ」で変える
   ・「視差効果を減らす」設定の人、JavaScript が動かない環境では、最初から表示したまま

   この JS は <head> で読み込む（ページが表示される前に「隠す準備」をするため）
   ========================================================= */
(() => {
  const root = document.documentElement;
  const START_LINE = "-15%"; // 画面の下から 15% 入ったところで動き始める
  const STAGGER = 0.08; // 同時に入ったときの、1つごとの遅れ（秒）
  const MAX_STEPS = 8; // 遅らせるのは 8 つ目まで（それ以降は同じ遅れ）
  const ROW_GAP = 40; // 上端の差がこれ以下（px）なら「同じ行」とみなして、左から順に出す
  const REPLAY = true; // true：下へスクロールして入るたびに動く ／ false：1回だけ（一度出たらそのまま）

  // 古いブラウザ・「視差効果を減らす」設定のときは何もしない（＝最初から表示したまま）
  if (!("IntersectionObserver" in window)) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  // 「隠す準備」の合図。CSS は html.reveal-on のときだけ data-reveal を透明にする
  root.classList.add("reveal-on");

  const ownerOf = new WeakMap(); // 見張っている要素 → そのまとまり
  const partsOf = new WeakMap(); // まとまり → 隠している部品
  const animatedOf = new WeakMap(); // まとまり → 表示したときに動かした要素
  const waiting = new Set(); // まだ表示していないまとまり

  // 箱を作る要素を集める。display: contents（箱を作らない）の要素は、中の要素を代わりに使う
  // （パレットワールドの PC 版のように、まとまりの中身を絶対配置しているとき）
  const boxesOf = (el) => (getComputedStyle(el).display === "contents" ? [...el.children].flatMap(boxesOf) : [el]);

  // 画面に入った位置：まとまりの中でいちばん上の部品の位置
  function rectOf(group) {
    const rects = boxesOf(group)
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width || r.height);
    if (!rects.length) return null;
    return {
      top: Math.min(...rects.map((r) => r.top)),
      left: Math.min(...rects.map((r) => r.left)),
      bottom: Math.max(...rects.map((r) => r.bottom)),
    };
  }

  // まとまりを表示する（animate が false なら、動かさずにすぐ表示）
  function show(group, delay, animate) {
    if (!waiting.delete(group)) return; // もう表示している
    const animated = boxesOf(group); // 実際に動かす要素（ふつうは group 自身）
    animatedOf.set(group, animated);
    for (const el of [group, ...partsOf.get(group), ...animated]) {
      el.classList.add("is-shown");
      if (!REPLAY) io.unobserve(el); // 1回だけのときは、もう見張らない
    }
    if (!animate) return;
    for (const el of animated) {
      el.style.setProperty("--reveal-delay", `${delay}s`);
      el.classList.add("is-revealing");
    }
  }

  // まとまりを「表示前」（透明で少し下）に戻す。画面の下へ完全に出たときだけ呼ぶので、見ている人には見えない
  function hide(group) {
    if (waiting.has(group)) return; // まだ表示していない
    waiting.add(group);
    for (const el of [group, ...partsOf.get(group), ...(animatedOf.get(group) || [])]) {
      el.classList.remove("is-shown", "is-revealing");
      el.style.removeProperty("--reveal-delay");
    }
  }

  // 動き終わったら後片付け（並べ直しや複製のときに、もう一度動かないように）
  function cleanUp(e) {
    if (e.animationName !== "reveal-up") return;
    const el = e.target;
    el.classList.remove("is-revealing");
    el.style.removeProperty("--reveal-delay");
  }
  document.addEventListener("animationend", cleanUp);
  document.addEventListener("animationcancel", cleanUp);

  // 同時に入ったまとまりを、上の行 → 下の行、同じ行の中は左 → 右の順に出す
  function showInOrder(list) {
    const visible = [];
    for (const item of list) {
      // 画面より上（もう通り過ぎた所。リンクで下へ飛んだときなど）は、動かさずにすぐ表示
      if (item.rect.bottom <= 0) show(item.group, 0, false);
      else visible.push(item);
    }
    visible.sort((a, b) => a.rect.top - b.rect.top);
    const rows = [];
    for (const item of visible) {
      const row = rows[rows.length - 1];
      if (row && item.rect.top - row[0].rect.top <= ROW_GAP) row.push(item);
      else rows.push([item]);
    }
    rows
      .flatMap((row) => row.sort((a, b) => a.rect.left - b.rect.left))
      .forEach((item, i) => show(item.group, Math.min(i, MAX_STEPS) * STAGGER, true));
  }

  // 画面に入ったかの見張り（スクロールのたびに計算しない、ブラウザまかせの軽い方法）
  // 上は大きく広げて、「画面より上」も入ったものとして扱う（飛ばした所も表示しておくため）
  const io = new IntersectionObserver(
    (entries) => {
      const found = new Map();
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const group = ownerOf.get(entry.target);
        if (!group || !waiting.has(group) || found.has(group)) continue;
        found.set(group, { group, rect: rectOf(group) || entry.boundingClientRect });
      }
      showInOrder([...found.values()]);
    },
    { rootMargin: `100000px 0px ${START_LINE} 0px` }
  );

  // 画面の下へ完全に出たかの見張り（上にスクロールして戻ったとき）。出たら「表示前」に戻す
  // 画面の上へ出たもの（下へスクロールして通り過ぎたもの）は、表示したままにする
  const outIo = REPLAY
    ? new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) continue;
          const group = ownerOf.get(entry.target);
          if (!group || waiting.has(group)) continue;
          const rect = rectOf(group);
          if (rect && rect.top >= innerHeight) hide(group);
        }
      })
    : null;

  // ページのいちばん下まで来たら、画面に見えているのに「15% の線」まで上がれないものも出す
  // （ページの最後に置く高さ 1px の目印。上に -1px ずらすので、ページの長さは変わらない）
  const end = document.createElement("div");
  end.setAttribute("aria-hidden", "true");
  end.style.cssText = "height: 1px; margin: -1px 0 0; padding: 0; pointer-events: none;";
  new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    const list = [];
    for (const group of waiting) {
      const rect = rectOf(group);
      if (rect && rect.top < innerHeight) list.push({ group, rect });
    }
    showInOrder(list);
  }).observe(end);

  // data-reveal のついた要素を探して、見張りを始める
  // ARCHIVE のように JavaScript で後から作る要素は、作ったあとに Reveal.scan(親の要素) を呼ぶ
  function scan(scope = document) {
    const groups = [...(scope.matches?.("[data-reveal]") ? [scope] : []), ...scope.querySelectorAll("[data-reveal]")];
    for (const group of groups) {
      if (ownerOf.has(group) || group.classList.contains("is-shown")) continue;
      // 箱を作らないまとまりは、中の部品を隠して、部品を見張る
      const parts = boxesOf(group).filter((el) => el !== group);
      partsOf.set(group, parts);
      waiting.add(group);
      for (const el of [group, ...parts]) {
        if (el !== group) el.classList.add("reveal-part");
        ownerOf.set(el, group);
        io.observe(el);
        outIo?.observe(el);
      }
    }
  }

  window.Reveal = { scan };

  function start() {
    try {
      document.body.append(end);
      scan();
    } catch (error) {
      // うまく動かなかったときは、隠さずに全部表示する
      root.classList.remove("reveal-on");
      console.warn("reveal:", error);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
