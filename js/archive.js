/* =========================================================
   ARCHIVE: メイソンリーレイアウト + 作品の詳細（モーダル）
   1. data/archive.json を読み込む
      "video" と "poster" がある作品は、画像の代わりに動画を表示する
      "items" がある作品は「コレクション」：cover を1枚だけ表示する
      詳細のメイン画像（動画）は、assets/archive/full/ に同じ名前のファイルがあれば、そちらを使う
   2. 画像（動画）を1枚ずつ「いちばん低い列」に入れる（左→右の順になる）
   3. 短い列の画像を少しずつ伸ばして、列の下端をだいたいそろえる
   4. 画面幅が変わったら 2〜3 をやり直す
      （サムネの要素は作り直さずに列を移すだけなので、画面の中にある表示済みのサムネは消えない・もう一度動かない）
   5. 作品をクリックすると詳細（モーダル）が開く
      メイン画像（コレクションはスライド）→ ほかの画像（"images"）→ 作品名・分野・年・説明 → Process の画像
   列の数は CSS の --cols（4 / 3 / 2）を読む
   ========================================================= */
(() => {
  const DATA_URL = "data/archive.json";
  const MAX_STRETCH = 0.1; // 1枚あたり、元の高さの最大10%まで伸ばす

  const grid = document.querySelector(".archive-grid");
  if (!grid) return;

  let items = []; // { el, data, index }
  let lastWidth = 0;
  let lastCols = 0;

  /* ---------- 1. データを読み込んで、作品の要素を作る ---------- */
  async function load() {
    let data;
    try {
      const res = await fetch(DATA_URL);
      if (!res.ok) throw new Error(res.status);
      data = await res.json();
    } catch (e) {
      // ファイルを直接開いた（file://）ときは、ブラウザの制限で JSON を読めない
      showMessage(
        location.protocol === "file:"
          ? "ARCHIVE は、ローカルサーバー（VS Code の Live Server など）で開くと表示されます。"
          : "ARCHIVE の読み込みに失敗しました。"
      );
      console.warn("archive:", e);
      return;
    }

    items = data
      .map((d, index) => ({ data: normalize(d), index }))
      .filter(({ data: d, index }) => {
        // 画像（src）・動画（video）・コレクション（cover）のどれかと、縦横のサイズが必要
        const ok = d && (d.src || d.video || d.cover) && d.width > 0 && d.height > 0;
        if (!ok) console.warn(`archive.json の ${index} 番目に src（または video / cover）/ width / height がありません`, d);
        return ok;
      })
      .map(({ data: d, index }) => ({ data: d, index, el: createItem(d, index) }));

    layout(true);
    window.Reveal?.scan(grid); // 並べ終わったサムネを、スクロールで表示する対象にする
    new ResizeObserver(() => layout()).observe(grid);
    setupVideos();
  }

  // "items" を持つ作品は「コレクション」。cover や width / height が無ければ、items の1枚目を使う
  function normalize(d) {
    if (!d || !Array.isArray(d.items)) return d;
    const list = d.items.filter((it) => it && it.src);
    if (!list.length) return { ...d, items: undefined };
    const first = list[0];
    return {
      ...d,
      items: list,
      cover: d.cover || first.src,
      width: d.width || first.width,
      height: d.height || first.height,
    };
  }

  function createItem(d, index) {
    const el = document.createElement("div");
    el.className = "archive-item";
    // スクロールで表示するアニメーション（js/reveal.js）。この行を消すと、サムネは動かずに最初から表示
    el.dataset.reveal = "";
    el.dataset.index = index; // JSON の何番目の作品か
    if (d.crop === false) el.dataset.crop = "false";
    const alt = [d.title, d.category, d.year].filter(Boolean).join(" / ");

    // 中身を入れるボタン。クリックすると詳細（モーダル）が開く。
    // コレクションは、ボタンを左下に小さめに置き、後ろのカードを el の ::before / ::after で描く
    const n = d.items ? d.items.length : 0;
    const count = `${n} ${n === 1 ? "work" : "works"}`;
    if (d.items) el.classList.add("archive-item--collection");
    const box = document.createElement("button");
    box.type = "button";
    box.className = "archive-item__inner";
    box.setAttribute(
      "aria-label",
      d.items ? `${d.title || "コレクション"}（${count}）を開く` : `${d.title || "作品"} の詳細を開く`
    );
    box.addEventListener("click", () => openModal(d, box));
    el.append(box);

    // 画像（動画の作品ではポスター画像、コレクションでは cover の画像）
    const imgSrc = d.items ? d.cover : d.video ? d.poster || d.src : d.src;
    if (imgSrc) {
      const img = document.createElement("img");
      img.src = imgSrc;
      img.width = d.width; // 読み込む前から縦横比がわかるように
      img.height = d.height;
      img.loading = "lazy";
      img.decoding = "async";
      img.alt = alt;
      box.append(img);
    }

    if (d.video && !d.items) {
      el.classList.add("archive-item--video");
      box.append(createVideo(d, alt));
    }

    // マウスを乗せたときの「四角い枠」と「タイトル」（Selected Works と同じ動き）
    const frame = document.createElement("span");
    frame.className = "archive-item__frame";
    frame.setAttribute("aria-hidden", "true"); // 飾りなので読み上げない
    box.append(frame);
    if (d.title) {
      const title = document.createElement("span");
      title.className = "archive-item__title";
      title.setAttribute("aria-hidden", "true"); // 作品名はボタンの aria-label で読み上げる
      title.textContent = d.title;
      box.append(title);
    }

    // コレクションの枚数（右下の「8 works」）
    if (d.items) {
      const badge = document.createElement("span");
      badge.className = "archive-item__count";
      badge.setAttribute("aria-hidden", "true"); // 枚数はボタンの aria-label で読み上げる
      badge.textContent = count;
      box.append(badge);
    }
    return el;
  }

  /* ---------- 5. 作品の詳細（モーダル） ----------
     上から：メイン画像（コレクションはスライド）→ ほかの画像（"images"）→ 作品名・分野・年・説明 → Process の画像
     モーダルの中は縦にスクロールできる。Esc キーと × ボタンで閉じる */
  let modal = null; // 最初に開いたときに作る
  let current = null; // { d: 開いている作品, i: スライドの何枚目か, opener: 開いたボタン }

  function buildModal() {
    const dlg = document.createElement("dialog");
    dlg.className = "archive-modal";
    dlg.setAttribute("aria-labelledby", "archive-modal-title");
    dlg.innerHTML = `
      <div class="archive-modal__head">
        <p class="archive-modal__count" aria-live="polite"></p>
        <button class="archive-modal__close" type="button" aria-label="閉じる"></button>
      </div>
      <div class="archive-modal__body">
        <figure class="archive-modal__hero"></figure>
        <div class="archive-modal__stage">
          <button class="archive-modal__nav archive-modal__nav--prev" type="button" aria-label="前の作品"></button>
          <figure class="archive-modal__figure">
            <img class="archive-modal__img" alt="" />
            <figcaption class="archive-modal__caption"></figcaption>
          </figure>
          <button class="archive-modal__nav archive-modal__nav--next" type="button" aria-label="次の作品"></button>
        </div>
        <div class="archive-modal__more"></div>
        <div class="archive-modal__info">
          <h2 class="archive-modal__title" id="archive-modal-title"></h2>
          <p class="archive-modal__meta"></p>
          <p class="archive-modal__desc"></p>
          <a class="archive-modal__link"></a>
        </div>
        <section class="archive-modal__process" aria-labelledby="archive-modal-process-title">
          <h3 class="archive-modal__process-title" id="archive-modal-process-title">Process</h3>
          <div class="archive-process"></div>
        </section>
      </div>`;
    document.body.append(dlg);

    const q = (sel) => dlg.querySelector(sel);
    const m = {
      dlg,
      count: q(".archive-modal__count"),
      hero: q(".archive-modal__hero"),
      more: q(".archive-modal__more"),
      stage: q(".archive-modal__stage"),
      img: q(".archive-modal__img"),
      caption: q(".archive-modal__caption"),
      prev: q(".archive-modal__nav--prev"),
      next: q(".archive-modal__nav--next"),
      title: q(".archive-modal__title"),
      meta: q(".archive-modal__meta"),
      desc: q(".archive-modal__desc"),
      link: q(".archive-modal__link"),
      process: q(".archive-modal__process"),
      processGrid: q(".archive-process"),
    };

    m.prev.addEventListener("click", () => show(current.i - 1));
    m.next.addEventListener("click", () => show(current.i + 1));
    q(".archive-modal__close").addEventListener("click", () => dlg.close());

    // コレクション：キーボードの ← → で移動（Esc で閉じるのは <dialog> が自動でやる）
    dlg.addEventListener("keydown", (e) => {
      if (!current?.d.items) return;
      if (e.key === "ArrowLeft") show(current.i - 1);
      if (e.key === "ArrowRight") show(current.i + 1);
    });

    // コレクション（スマホ）：スライドの上で左右にスワイプして移動
    let touchX = null;
    m.stage.addEventListener("touchstart", (e) => (touchX = e.touches[0].clientX), { passive: true });
    m.stage.addEventListener("touchend", (e) => {
      if (touchX === null) return;
      const dx = e.changedTouches[0].clientX - touchX;
      if (Math.abs(dx) > 40) show(current.i + (dx < 0 ? 1 : -1));
      touchX = null;
    });

    // 閉じたら：動画を止める → ページのスクロールを戻す → 開いたボタンにフォーカスを戻す
    dlg.addEventListener("close", () => {
      m.hero.replaceChildren();
      document.documentElement.classList.remove("is-modal-open");
      current?.opener.focus();
    });

    const done = () => m.img.classList.remove("is-loading");
    m.img.addEventListener("load", done);
    m.img.addEventListener("error", done);

    // モーダルの幅が変わったら、Process の画像を並べ直す
    new ResizeObserver(() => layoutProcess()).observe(m.processGrid);
    return m;
  }

  function openModal(d, opener) {
    modal ??= buildModal();
    current = { d, i: 0, opener };
    const isCollection = Boolean(d.items);

    // メイン：ふつうの作品は画像（動画）を1つ、コレクションはスライド
    modal.hero.hidden = isCollection;
    modal.stage.hidden = !isCollection;
    modal.count.hidden = !isCollection || d.items.length === 1;
    modal.dlg.classList.toggle("is-single", isCollection && d.items.length === 1); // 1枚だけなら前へ・次へを隠す
    if (isCollection) show(0);
    else renderHero(d);
    renderMore(d.images); // メイン画像の下に並べる画像

    // 作品名・分野・年・説明・リンク（無い項目は表示しない）
    modal.title.textContent = d.title || "";
    modal.meta.textContent = [d.category, d.year].filter(Boolean).join(" / ");
    modal.meta.hidden = !modal.meta.textContent;
    modal.desc.textContent = d.description || "";
    modal.desc.hidden = !d.description;
    modal.link.hidden = !d.link;
    if (d.link) {
      modal.link.href = d.link;
      modal.link.textContent = d.linkLabel || "作品を見る";
      const external = /^https?:\/\//.test(d.link); // 別のサイトなら新しいタブで開く
      modal.link.target = external ? "_blank" : "";
      modal.link.rel = external ? "noopener" : "";
    }

    renderProcess(d.process);

    modal.dlg.showModal();
    modal.dlg.scrollTop = 0; // いつも上から表示
    document.documentElement.classList.add("is-modal-open"); // 後ろのページをスクロールさせない
  }

  // メイン画像（動画）。幅いっぱい、ただし縦長の作品は画面の高さに収まる大きさ（CSS の --ratio）
  /* ---------- 高画質の画像・動画（assets/archive/full/）----------
     full フォルダに「サムネと同じファイル名」で入れておくと、詳細ではそちらを使う。
     archive.json に "full": "パス" と書いた場合は、そのファイルを使う */
  const FULL_DIR = "assets/archive/full/";
  const MAX_FULL_VIDEO_MB = 30; // これより大きい動画は重すぎるので使わない（サムネの動画のまま）

  // サムネのパスから、full フォルダの同じ名前のパスを作る
  function fullPath(src, written) {
    if (written) return written;
    if (!src || src.startsWith(FULL_DIR)) return null;
    return FULL_DIR + src.split("/").pop();
  }

  // メイン画像（動画）。幅いっぱい、ただし縦長の作品は画面の高さに収まる大きさ（CSS の --ratio）
  function renderHero(d) {
    const alt = [d.title, d.category, d.year].filter(Boolean).join(" / ");
    const opened = current; // あとで「まだ同じ作品を開いているか」を確かめるため
    const stillOpen = () => modal.dlg.open && current === opened;
    let media;
    if (d.video) {
      media = document.createElement("video");
      media.muted = true;
      media.defaultMuted = true;
      media.loop = true;
      media.playsInline = true;
      media.controls = true; // 止めたり音を出したりできるように
      media.setAttribute("muted", "");
      media.setAttribute("playsinline", "");
      media.setAttribute("aria-label", alt);
      media.autoplay = !reduceMotion.matches; // 動きを減らしたい人には自動再生しない
      media.preload = reduceMotion.matches ? "none" : "auto";
      if (d.poster) {
        media.poster = d.poster;
        upgrade(fullPath(d.poster, d.full), d.full, () => stillOpen() && (media.poster = fullPath(d.poster, d.full)));
      }
      // 高画質の動画があって重すぎなければ、そちらを再生する（無ければサムネの動画）
      fullVideo(fullPath(d.video, d.fullVideo), d.fullVideo).then((url) => {
        if (stillOpen()) media.src = url || d.video;
      });
    } else {
      media = document.createElement("img");
      media.src = d.src; // まずはサムネの画像（読み込み済みなので、すぐ出る）
      media.alt = alt;
      media.decoding = "async";
      // 高画質の画像があれば、読み込めたら差し替える
      upgrade(fullPath(d.src, d.full), d.full, (url) => stillOpen() && (media.src = url));
    }
    media.width = d.width;
    media.height = d.height;
    media.className = "archive-modal__media";
    media.style.setProperty("--ratio", d.width / d.height);
    modal.hero.replaceChildren(media, ...caption(d.caption));
  }

  // 画像の下の説明（"caption"）。無ければ何も作らない
  function caption(text) {
    if (!text) return [];
    const cap = document.createElement("figcaption");
    cap.className = "archive-modal__more-caption";
    cap.textContent = text;
    return [cap];
  }

  // "images"：メイン画像の下に、ほかの画像をメイン画像と同じ大きさで縦に並べる
  // full フォルダに同じ名前の画像があれば、その画像が読み込まれたあとで高画質に差し替える
  function renderMore(list) {
    const data = (Array.isArray(list) ? list : []).filter((p) => p && p.src);
    const opened = current;
    modal.more.hidden = !data.length;
    modal.more.replaceChildren(
      ...data.map((p, i) => {
        const fig = document.createElement("figure");
        fig.className = "archive-modal__more-item";
        const img = document.createElement("img");
        img.className = "archive-modal__media";
        img.src = p.src;
        img.alt = p.caption || `${opened.d.title || ""} ${i + 2}`.trim();
        img.loading = "lazy"; // 見える位置までスクロールしたら読み込む
        img.decoding = "async";
        const hasSize = p.width > 0 && p.height > 0;
        if (hasSize) {
          img.width = p.width;
          img.height = p.height;
          img.style.setProperty("--ratio", p.width / p.height);
        }
        let upgraded = false;
        img.addEventListener("load", () => {
          // width / height が書かれていないときは、読み込んでから本当の縦横比にする
          if (!hasSize) img.style.setProperty("--ratio", img.naturalWidth / img.naturalHeight);
          if (upgraded) return;
          upgraded = true;
          upgrade(fullPath(p.src, p.full), p.full, (url) => modal.dlg.open && current === opened && (img.src = url));
        });
        fig.append(img, ...caption(p.caption));
        return fig;
      })
    );
  }

  // 高画質の画像を裏で読み込み、読み込めたら apply(url) で差し替える。
  // 読み込めなければサムネのまま（"full" を書いたのに無いときだけ、コンソールに知らせる）
  function upgrade(url, written, apply) {
    if (!url) return;
    const hi = new Image();
    hi.src = url;
    hi.decode()
      .then(() => apply(url))
      .catch(() => {
        if (written) console.warn(`archive: "full" の画像が読み込めませんでした。サムネの画像のまま表示します: ${url}`);
      });
  }

  // 高画質の動画が「ある」かつ「重すぎない」ときだけ、その URL を返す（それ以外は null）
  async function fullVideo(url, written) {
    if (!url) return null;
    try {
      const res = await fetch(url, { method: "HEAD" }); // 中身は読まずに、大きさだけ聞く
      const mb = Number(res.headers.get("content-length")) / 1024 / 1024;
      if (!res.ok) throw new Error(res.status);
      if (!mb || mb > MAX_FULL_VIDEO_MB) {
        console.warn(
          `archive: 高画質の動画が大きすぎるので（${mb.toFixed(0)}MB）、サムネの動画を使います。` +
            `${MAX_FULL_VIDEO_MB}MB 以下に圧縮すると使われます: ${url}`
        );
        return null;
      }
      return url;
    } catch {
      if (written) console.warn(`archive: "fullVideo" の動画が見つかりませんでした: ${url}`);
      return null;
    }
  }

  // コレクションのスライド：i 枚目を表示（full フォルダに同じ名前の画像があれば高画質に差し替え）
  function show(i) {
    const list = current.d.items;
    if (i < 0 || i >= list.length) return; // 最初と最後で止まる
    current.i = i;
    const it = list[i];
    const { img } = modal;

    modal.count.textContent = `${i + 1} / ${list.length}`;
    modal.caption.textContent = it.caption || "";
    modal.caption.hidden = !it.caption;
    modal.prev.disabled = i === 0;
    modal.next.disabled = i === list.length - 1;

    const full = fullPath(it.src, it.full);
    if (img.getAttribute("src") !== it.src && img.getAttribute("src") !== full) {
      img.classList.add("is-loading"); // 読み込むまで透明 → 読み込んだらふわっと出す
      if (it.width && it.height) {
        img.width = it.width;
        img.height = it.height;
        img.style.setProperty("--ratio", it.width / it.height);
      } else {
        img.removeAttribute("width");
        img.removeAttribute("height");
        img.style.removeProperty("--ratio");
      }
      img.src = it.src;
      const opened = current.d;
      upgrade(full, it.full, (url) => {
        if (modal.dlg.open && current.d === opened && current.i === i) img.src = url; // まだ同じ1枚を見ているときだけ
      });
    }
    img.alt = it.caption || `${current.d.title || ""} ${i + 1}`.trim();

    // 前後の画像を先に読み込んでおく（切り替えを速く）
    [list[i - 1], list[i + 1]].forEach((n) => n && (new Image().src = n.src));
  }

  /* ---------- Process の画像：ジャスティファイド（justified）レイアウト ----------
     行ごとに高さをそろえて、横幅いっぱいに並べる。縦横比は変えない（切らない）。
     1行の目安の高さは PC 240px / スマホ 160px。最後の行は伸ばさない */
  const PROCESS_ROW = { pc: 240, sp: 160 };
  const isSmall = matchMedia("(max-width: 600px)");
  let processItems = []; // { fig, ratio }
  let processWidth = 0;

  function renderProcess(list) {
    const data = (Array.isArray(list) ? list : []).filter((p) => p && p.src);
    modal.process.hidden = !data.length; // "process" が無い作品は見出しごと出さない

    processItems = data.map((p, i) => {
      const fig = document.createElement("figure");
      fig.className = "archive-process__item";

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "archive-process__open";
      btn.setAttribute("aria-label", `${p.caption || `過程の画像 ${i + 1}`} を拡大する`);

      const img = document.createElement("img");
      img.src = p.src;
      img.alt = p.caption || "";
      img.loading = "lazy";
      img.decoding = "async";
      const item = { fig, img, ratio: p.width > 0 && p.height > 0 ? p.width / p.height : 0 };
      if (item.ratio) {
        img.width = p.width;
        img.height = p.height;
      } else {
        // width / height が書かれていないときは、読み込んでから本当の縦横比で並べ直す
        img.loading = "eager";
        img.addEventListener("load", () => {
          item.ratio = img.naturalWidth / img.naturalHeight;
          layoutProcess(true);
        });
      }
      btn.append(img);
      btn.addEventListener("click", () => openZoom(p, btn));
      fig.append(btn);

      if (p.caption) {
        const cap = document.createElement("figcaption");
        cap.className = "archive-process__caption";
        cap.textContent = p.caption;
        fig.append(cap);
      }
      return item;
    });

    modal.processGrid.replaceChildren();
    processWidth = 0; // 新しい作品なので、幅が前と同じでも必ず並べ直す
    layoutProcess(true);
  }

  function layoutProcess(force = false) {
    const grid = modal?.processGrid;
    if (!grid || !processItems.length) return;
    const width = grid.clientWidth;
    if (!width || (!force && width === processWidth)) return; // 閉じている間や、幅が変わっていないとき
    processWidth = width;

    const target = isSmall.matches ? PROCESS_ROW.sp : PROCESS_ROW.pc;
    const gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
    const rows = [];
    let row = [];
    let sum = 0; // 行の画像の「横 ÷ 縦」の合計

    // 行を確定：高さ = (行の幅 − すき間) ÷ 縦横比の合計 → ぴったり横幅いっぱいになる
    const flush = (last) => {
      let h = (width - gap * (row.length - 1)) / sum;
      if (last) h = Math.min(h, target); // 最後の行は目安の高さのまま（伸ばさない）
      const rowEl = document.createElement("div");
      rowEl.className = "archive-process__row";
      row.forEach((it) => {
        const r = it.ratio || 1;
        it.fig.style.width = `${h * r}px`;
        it.img.style.aspectRatio = r;
        rowEl.append(it.fig);
      });
      rows.push(rowEl);
      row = [];
      sum = 0;
    };

    for (const it of processItems) {
      row.push(it);
      sum += it.ratio || 1;
      // 目安の高さで並べたときに横幅に届いたら、その行は終わり
      if (sum * target + gap * (row.length - 1) >= width) flush(false);
    }
    if (row.length) flush(true);
    grid.replaceChildren(...rows);
  }

  isSmall.addEventListener("change", () => layoutProcess(true));

  /* ---------- Process の画像を1枚だけ大きく表示（もう1つの <dialog> を上に重ねる）----------
     Esc・× ボタン・画像のまわりのクリックで閉じて、詳細に戻る */
  let zoom = null;

  function buildZoom() {
    const dlg = document.createElement("dialog");
    dlg.className = "archive-zoom";
    dlg.setAttribute("aria-label", "画像の拡大表示");
    dlg.innerHTML = `
      <button class="archive-modal__close archive-zoom__close" type="button" aria-label="閉じる"></button>
      <figure class="archive-zoom__figure">
        <img class="archive-zoom__img" alt="" />
        <figcaption class="archive-zoom__caption"></figcaption>
      </figure>`;
    document.body.append(dlg);
    const z = {
      dlg,
      img: dlg.querySelector(".archive-zoom__img"),
      caption: dlg.querySelector(".archive-zoom__caption"),
      opener: null,
    };
    dlg.addEventListener("click", () => dlg.close()); // どこをクリックしても閉じる
    dlg.addEventListener("close", () => z.opener?.focus());
    return z;
  }

  function openZoom(p, opener) {
    zoom ??= buildZoom();
    zoom.opener = opener;
    if (p.width > 0 && p.height > 0) {
      zoom.img.width = p.width;
      zoom.img.height = p.height;
    } else {
      zoom.img.removeAttribute("width");
      zoom.img.removeAttribute("height");
    }
    zoom.img.src = p.src;
    zoom.img.alt = p.caption || "";
    zoom.caption.textContent = p.caption || "";
    zoom.caption.hidden = !p.caption;
    zoom.dlg.showModal();
  }

  /* ---------- 動画サムネイル ---------- */
  // 「視差効果を減らす」の設定と、マウスが使える端末（PC）かどうか
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const canHover = matchMedia("(hover: hover) and (pointer: fine)");
  const videos = [];

  function createVideo(d, alt) {
    const video = document.createElement("video");
    video.muted = true; // 音なし（自動再生には muted が必要）
    video.defaultMuted = true;
    video.loop = true;
    video.playsInline = true; // iPhone で全画面にならないように
    video.preload = "none"; // 再生するまで動画を読み込まない
    video.setAttribute("muted", "");
    video.setAttribute("playsinline", "");
    video.setAttribute("aria-label", alt);
    video.src = d.video;
    // 最初のコマが出たら表示する（それまではポスター画像が見えている）
    video.addEventListener("playing", () => video.classList.add("is-playing"));
    video.addEventListener("error", () => video.classList.remove("is-playing"));
    videos.push(video);
    return video;
  }

  function play(video) {
    if (reduceMotion.matches) return; // 動きを減らしたい人には再生しない
    const p = video.play();
    if (p) p.catch(() => {}); // すぐ止めたとき等のエラーは無視
  }

  function setupVideos() {
    if (!videos.length) return;

    // PC：マウスを乗せている間だけ再生
    videos.forEach((video) => {
      const item = video.parentElement;
      item.addEventListener("mouseenter", () => canHover.matches && play(video));
      item.addEventListener("mouseleave", () => canHover.matches && video.pause());
    });

    // スマホ：画面に映っている間だけ再生（4分の1以上見えたら）
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach(({ target, isIntersecting }) => {
          if (canHover.matches) return;
          if (isIntersecting) play(target);
          else target.pause();
        });
      },
      { threshold: 0.25 }
    );
    videos.forEach((video) => io.observe(video));

    // 途中で「視差効果を減らす」をオンにしたら、すべて止める
    reduceMotion.addEventListener("change", () => {
      if (reduceMotion.matches) videos.forEach((v) => v.pause());
    });
  }

  function showMessage(text) {
    const p = document.createElement("p");
    p.className = "archive-message";
    p.textContent = text;
    grid.replaceChildren(p);
  }

  /* ---------- 2〜3. 並べる ＋ 下端をそろえる ---------- */
  function layout(force = false) {
    const cols = parseInt(getComputedStyle(grid).getPropertyValue("--cols"), 10) || 4;
    const width = grid.clientWidth;
    // 幅も列数も変わっていなければ何もしない（高さの変化だけで呼ばれたとき）
    if (!force && width === lastWidth && cols === lastCols) return;
    lastWidth = width;
    lastCols = cols;

    // 列を作る
    const colEls = Array.from({ length: cols }, () => {
      const c = document.createElement("div");
      c.className = "archive-col";
      return c;
    });
    grid.replaceChildren(...colEls);

    const colWidth = colEls[0].getBoundingClientRect().width;
    const gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
    // コレクションの「後ろのカード」がはみ出す幅（CSS の --stack）
    const stack = parseFloat(getComputedStyle(grid).getPropertyValue("--stack")) || 0;

    // 画像を1枚ずつ、いちばん低い列へ（同じ高さなら左の列）
    const heights = new Array(cols).fill(0);
    const members = colEls.map(() => []);
    for (const item of items) {
      const { width: w, height: h } = item.data;
      // 元の縦横比のままの高さ。コレクションは、カードの分だけ画像を小さくして上に足す
      const base = item.data.items ? stack + ((colWidth - stack) * h) / w : (colWidth * h) / w;
      const c = heights.indexOf(Math.min(...heights));
      heights[c] += (members[c].length ? gap : 0) + base;
      members[c].push({ item, base, extra: 0 });
      colEls[c].append(item.el);
    }

    // いちばん長い列に合わせて、短い列の画像を伸ばす
    const target = Math.max(...heights);
    members.forEach((list, c) => {
      let need = target - heights[c];
      // 伸ばせる画像（crop: false 以外）に均等に分ける。1枚の上限は元の高さの10%
      let open = list.filter((m) => m.item.data.crop !== false);
      while (need > 0.5 && open.length) {
        const share = need / open.length;
        const capped = open.filter((m) => m.base * MAX_STRETCH - m.extra <= share);
        if (capped.length === 0) {
          open.forEach((m) => (m.extra += share));
          need = 0;
        } else {
          // 上限に届く画像は上限まで伸ばして、残りを他の画像で分け直す
          capped.forEach((m) => {
            need -= m.base * MAX_STRETCH - m.extra;
            m.extra = m.base * MAX_STRETCH;
          });
          open = open.filter((m) => !capped.includes(m));
        }
      }
      list.forEach((m) => {
        m.item.el.style.height = `${m.base + m.extra}px`;
      });
    });
  }

  load();
})();
