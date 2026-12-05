/* =========================================================
   ライトボックス：画像をクリック（タップ）すると、画面いっぱいに大きく表示する
   Figma「Lightbox（参考）」(113:89) を参考にした見た目

   使い方：画像をまとめている外側の要素に data-gallery="名前" をつける
     <div class="process-photos" data-gallery="shibutu-modeling">
       <img src="…" alt="説明" />   ← この中の画像が1つの「群」になる
       <img src="…" alt="説明" />      開いたら ‹ › や ← → で、群の中だけを順番に見られる
     </div>
   ・離れた場所でも、同じ名前の data-gallery は1つの群になる（上から順）
   ・<img> に直接 data-gallery をつけると、その1枚だけの群になる
   ・拡大した画像にキャプション（説明文）は出さない（画像の説明は、読み上げ用に alt を使う）
   ・高画質版：画像と同じフォルダの full/ に同じ名前のファイルがあれば、拡大表示ではそちらを使う
     （例：assets/works/shibutu/printing.jpg → assets/works/shibutu/full/printing.jpg）
     別のファイルを使いたいときは <img data-full="パス"> と書く
   ・JavaScript から開くときは Lightbox.open(画像のリスト, 何枚目か, 開いたボタン)
     （ARCHIVE の詳細の Process の画像は js/archive.js から、この方法で開いている）

   操作：× / 背景のクリック / Esc で閉じる。‹ › ボタン・← → キー・左右スワイプで前後へ（最後の次は最初に戻る）
   ズーム：PC　　 … 画像をクリックで拡大・もう一度クリックで元に戻す。拡大中はドラッグで動かす
　　　　　　　　　 トラックパッドのピンチ（または ctrl ＋ホイール）で拡大・縮小、2本指スクロールで動かす
　　　　　スマホ … 2本指のピンチで拡大・縮小、ダブルタップで拡大／元に戻す。拡大中は1本指で動かす
　　　　　キー　 … ＋ で拡大、− で縮小、0 で元に戻す
   ========================================================= */
(() => {
  const FADE_MS = 250; // 開く・閉じる・切り替えのフェード（css/style.css の .lightbox と同じ）
  const OUT_MS = 120; // 切り替えで、今の画像を消す時間
  const SWIPE_PX = 40; // これ以上横に動かしたらスワイプ
  const CLICK_ZOOM = 2; // クリック・ダブルタップで拡大する倍率
  const MAX_ZOOM = 4; // いちばん大きくできる倍率
  const DOUBLE_TAP_MS = 300; // この時間内に2回タップしたらダブルタップ
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const wait = (ms) => new Promise((r) => setTimeout(r, reduceMotion.matches ? 0 : ms));

  let box = null; // 最初に開いたときに作る
  let list = []; // 今の群の画像 { src, full, caption, alt, ratio }
  let index = 0;
  let opener = null; // 開いたときにフォーカスしていた要素（閉じたらそこに戻す）
  let closing = false;
  let showId = 0; // 切り替えの順番（速く連打したとき、古い読み込みで上書きしないため）
  const zoom = { s: 1, x: 0, y: 0 }; // ズーム：倍率 s、ずらす量 x・y（px）

  function build() {
    const dlg = document.createElement("dialog");
    dlg.className = "lightbox";
    dlg.setAttribute("aria-label", "画像の拡大表示");
    dlg.innerHTML = `
      <figure class="lightbox__figure">
        <img class="lightbox__img" alt="" draggable="false" />
      </figure>
      <p class="lightbox__count" aria-live="polite"></p>
      <button class="lightbox__close" type="button" aria-label="閉じる">
        <span class="lightbox__icon" aria-hidden="true"></span>
      </button>
      <button class="lightbox__nav lightbox__nav--prev" type="button" aria-label="前の画像">
        <span class="lightbox__icon" aria-hidden="true"></span>
      </button>
      <button class="lightbox__nav lightbox__nav--next" type="button" aria-label="次の画像">
        <span class="lightbox__icon" aria-hidden="true"></span>
      </button>`;
    document.body.append(dlg);

    const q = (sel) => dlg.querySelector(sel);
    const b = {
      dlg,
      figure: q(".lightbox__figure"),
      img: q(".lightbox__img"),
      count: q(".lightbox__count"),
      close: q(".lightbox__close"),
      prev: q(".lightbox__nav--prev"),
      next: q(".lightbox__nav--next"),
    };

    b.close.addEventListener("click", close);
    b.prev.addEventListener("click", () => go(-1));
    b.next.addEventListener("click", () => go(1));

    // 背景（画像・ボタン以外）をクリックしたら閉じる。画像をクリックしたらズーム（マウスのとき）
    dlg.addEventListener("click", (e) => {
      if (e.target === b.img) {
        if (pointerType === "mouse" && !moved) toggleZoom(e.clientX, e.clientY);
        return;
      }
      if (!moved && !e.target.closest("button")) close();
    });

    // Esc：<dialog> がすぐ閉じるのを止めて、フェードしてから閉じる
    dlg.addEventListener("cancel", (e) => {
      e.preventDefault();
      close();
    });

    dlg.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "ArrowRight") go(1);
      const c = center();
      if (e.key === "+" || e.key === "=") zoomAt(zoom.s * 1.5, c.x, c.y);
      if (e.key === "-") zoomAt(zoom.s / 1.5, c.x, c.y);
      if (e.key === "0") resetZoom();
    });

    // スマホ：左右にスワイプして前後へ（ズーム中・2本指のときはしない）
    let startX = null;
    let startY = 0;
    dlg.addEventListener("touchstart", (e) => {
      if (e.touches.length > 1 || zoom.s > 1) return void (startX = null);
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    }, { passive: true });
    dlg.addEventListener("touchend", (e) => {
      if (startX === null || zoom.s > 1) return;
      const dx = e.changedTouches[0].clientX - startX;
      const dy = e.changedTouches[0].clientY - startY;
      startX = null;
      if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
    });

    /* ---------- ズームの操作 ---------- */
    const pointers = new Map(); // 画面に触れている指（マウス）の位置
    let pointerType = "mouse";
    let moved = false; // 押してから動かした（クリック・タップではない）
    let drag = null; // ドラッグを始めたときの { 指の位置, ずらす量 }
    let pinch = null; // ピンチを始めたときの { 2本の指の距離, 真ん中, 倍率, ずらす量 }
    let lastTap = null; // ダブルタップ用：前にタップした時間と位置

    const mid = () => {
      const [a, c] = [...pointers.values()];
      return { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2, d: Math.hypot(a.x - c.x, a.y - c.y) || 1 };
    };
    const startDrag = () => {
      const [p] = [...pointers.values()];
      drag = p ? { px: p.x, py: p.y, x: zoom.x, y: zoom.y } : null;
    };

    dlg.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button") || (e.pointerType === "mouse" && e.button !== 0)) return;
      pointerType = e.pointerType;
      if (e.pointerType === "mouse") pointers.clear(); // マウスは1つだけ（前に離したのが届かなかったとき用）
      if (!pointers.size) moved = false;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const m = mid();
        pinch = { d: m.d, x: m.x, y: m.y, s: zoom.s, tx: zoom.x, ty: zoom.y };
        drag = null;
      } else if (pointers.size === 1) {
        startDrag();
      }
    });

    dlg.addEventListener("pointermove", (e) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      p.x = e.clientX;
      p.y = e.clientY;
      if (pinch && pointers.size >= 2) {
        // ピンチ：指の間の距離に合わせて拡大し、指の真ん中にある所がずれないように動かす
        const m = mid();
        const s = Math.min(Math.max(pinch.s * (m.d / pinch.d), 0.8), MAX_ZOOM);
        const c = center();
        zoom.x = m.x - c.x - ((pinch.x - c.x - pinch.tx) / pinch.s) * s;
        zoom.y = m.y - c.y - ((pinch.y - c.y - pinch.ty) / pinch.s) * s;
        zoom.s = s;
        moved = true;
        applyZoom(false, false);
      } else if (drag) {
        const dx = e.clientX - drag.px;
        const dy = e.clientY - drag.py;
        if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
        if (zoom.s > 1 && moved) {
          // ズーム中のドラッグ：画像を動かす
          if (pointerType === "mouse" && !dlg.classList.contains("is-grabbing")) {
            dlg.classList.add("is-grabbing");
            dlg.setPointerCapture(e.pointerId); // 画面の外でマウスを離しても、ちゃんと届くように
          }
          zoom.x = drag.x + dx;
          zoom.y = drag.y + dy;
          applyZoom(false);
        }
      }
    });

    const up = (e) => {
      if (!pointers.delete(e.pointerId)) return;
      dlg.classList.remove("is-grabbing");
      if (pinch && pointers.size < 2) {
        // ピンチが終わったら、小さくしすぎた分を戻して、はみ出し方を整える
        pinch = null;
        if (zoom.s < 1.05) resetZoom();
        else applyZoom(true);
        startDrag(); // 残った1本の指で、そのまま動かせるように
        return;
      }
      if (pointers.size) return;
      drag = null;
      if (zoom.s > 1) applyZoom(false);

      // ダブルタップ：拡大／元に戻す
      if (e.pointerType !== "mouse" && e.type === "pointerup" && !moved) {
        const now = performance.now();
        if (lastTap && now - lastTap.t < DOUBLE_TAP_MS && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) {
          lastTap = null;
          toggleZoom(e.clientX, e.clientY);
        } else {
          lastTap = { t: now, x: e.clientX, y: e.clientY };
        }
      }
    };
    dlg.addEventListener("pointerup", up);
    dlg.addEventListener("pointercancel", up);
    dlg.addEventListener("lostpointercapture", up);

    // ホイール：ピンチ（ctrl ＋ホイール）で拡大・縮小、ズーム中は2本指スクロールで動かす
    dlg.addEventListener("wheel", (e) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : 1;
      if (e.ctrlKey) {
        const dy = Math.min(Math.max(e.deltaY * unit, -50), 50);
        zoomAt(zoom.s * Math.exp(-dy * 0.01), e.clientX, e.clientY, false);
      } else if (zoom.s > 1) {
        zoom.x -= e.deltaX * unit;
        zoom.y -= e.deltaY * unit;
        applyZoom(false);
      }
    }, { passive: false });

    // Safari（Mac）のトラックパッドのピンチ。スマホでは指の動き（上の pointer）で処理するので使わない
    let gestureStart = 1;
    dlg.addEventListener("gesturestart", (e) => {
      e.preventDefault();
      gestureStart = zoom.s;
    });
    dlg.addEventListener("gesturechange", (e) => {
      e.preventDefault();
      if (!pointers.size) zoomAt(gestureStart * e.scale, e.clientX, e.clientY, false);
    });

    // 画面の大きさが変わったら、ズームを戻す
    addEventListener("resize", () => {
      if (dlg.open && zoom.s !== 1) resetZoom(false);
    });

    return b;
  }

  /* ---------- ズーム ---------- */
  // ズームしていないときの、画像の真ん中（画面の座標）と大きさ
  function center() {
    const { img } = box;
    const r = box.dlg.getBoundingClientRect();
    return {
      x: r.left + img.offsetLeft + img.offsetWidth / 2,
      y: r.top + img.offsetTop + img.offsetHeight / 2,
      w: img.offsetWidth,
      h: img.offsetHeight,
    };
  }

  // 画面の (px, py) にある所がずれないように、倍率を s にする
  function zoomAt(s, px, py, animate = true) {
    s = Math.min(Math.max(s, 1), MAX_ZOOM);
    const c = center();
    zoom.x = px - c.x - ((px - c.x - zoom.x) / zoom.s) * s;
    zoom.y = py - c.y - ((py - c.y - zoom.y) / zoom.s) * s;
    zoom.s = s;
    applyZoom(animate);
  }

  function toggleZoom(px, py) {
    if (zoom.s > 1) resetZoom();
    else zoomAt(CLICK_ZOOM, px, py);
  }

  function resetZoom(animate = true) {
    zoom.s = 1;
    zoom.x = 0;
    zoom.y = 0;
    applyZoom(animate);
  }

  // 画像に反映する。keepInside が true なら、画像の端が画面の内側に入って、すき間ができないようにする
  function applyZoom(animate, keepInside = true) {
    if (!box) return;
    if (keepInside) {
      const c = center();
      const vw = box.dlg.clientWidth;
      const vh = box.dlg.clientHeight;
      const fit = (t, size, mid, view) => {
        const half = (size * zoom.s) / 2;
        if (half * 2 <= view) return 0; // 画面より小さい向きは、真ん中のまま
        return Math.min(Math.max(t, view - half - mid), half - mid);
      };
      zoom.x = fit(zoom.x, c.w, c.x, vw);
      zoom.y = fit(zoom.y, c.h, c.y, vh);
    }
    const { img } = box;
    img.classList.toggle("is-moving", !animate);
    img.style.transform = zoom.s === 1 && !zoom.x && !zoom.y ? "" : `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.s})`;
    box.dlg.classList.toggle("is-zoomed", zoom.s > 1);
  }

  // 高画質版のパス：同じフォルダの full/ に、同じ名前
  function fullOf(src) {
    if (!src || /\/full\//.test(src)) return null;
    return src.replace(/\/([^/?#]+)([?#].*)?$/, "/full/$1");
  }

  /* ---------- 開く・閉じる ---------- */
  // items：[{ src, full, caption, alt, width, height }]、start：何枚目から（0 から数える）
  function open(items, start = 0, from = document.activeElement) {
    list = (items || []).filter((it) => it && it.src).map((it) => ({
      ...it,
      full: it.full === undefined ? fullOf(it.src) : it.full,
      ratio: it.ratio || (it.width > 0 && it.height > 0 ? it.width / it.height : 0),
    }));
    if (!list.length) return;
    box ??= build();
    opener = from;
    closing = false;

    const many = list.length > 1;
    box.prev.hidden = !many; // 1枚だけなら矢印と枚数を出さない
    box.next.hidden = !many;
    box.count.hidden = !many;

    show(Math.min(Math.max(start, 0), list.length - 1), false);
    if (!box.dlg.open) {
      box.dlg.classList.remove("is-visible");
      box.dlg.showModal();
      document.documentElement.classList.add("is-lightbox-open"); // 後ろのページをスクロールさせない
      box.close.focus();
      requestAnimationFrame(() => requestAnimationFrame(() => box.dlg.classList.add("is-visible"))); // フェードイン
    }
  }

  async function close() {
    if (!box?.dlg.open || closing) return;
    closing = true;
    box.dlg.classList.remove("is-visible"); // フェードアウト
    await wait(FADE_MS);
    if (!closing) return; // 閉じている間にもう一度開いた
    box.dlg.close();
    closing = false;
    document.documentElement.classList.remove("is-lightbox-open");
    box.img.removeAttribute("src");
    resetZoom(false);
    opener?.focus?.({ preventScroll: true });
  }

  /* ---------- 切り替え ---------- */
  function go(step) {
    if (list.length < 2) return;
    show((index + step + list.length) % list.length, true); // 最後の次は最初へ（ループ）
  }

  async function show(i, fade) {
    const id = ++showId;
    const it = list[i];
    index = i;
    box.count.textContent = `${i + 1} / ${list.length}`;

    if (fade) {
      box.figure.classList.add("is-hidden"); // 今の画像を消す
      await wait(OUT_MS);
      if (id !== showId) return;
    }

    resetZoom(false); // 次の画像は、ズームしていない状態で出す
    const { img } = box;
    img.alt = it.alt || it.caption || "";
    if (it.ratio) img.style.setProperty("--ratio", it.ratio);
    else img.style.removeProperty("--ratio");
    img.src = it.src;

    // 縦横比がわからないときは、読み込んでから決める
    try {
      await img.decode();
    } catch {}
    if (id !== showId) return;
    if (!it.ratio && img.naturalWidth) {
      it.ratio = img.naturalWidth / img.naturalHeight;
      img.style.setProperty("--ratio", it.ratio);
    }
    box.figure.classList.remove("is-hidden"); // 出す

    // 高画質版があれば、読み込めたら差し替える（無ければ今の画像のまま）
    if (it.full && it.full !== it.src) {
      const hi = new Image();
      hi.src = it.full;
      hi.decode()
        .then(() => {
          if (id === showId && box.dlg.open) img.src = it.full;
        })
        .catch(() => {});
    }

    // 前後の画像を先に読み込んでおく（切り替えを速く）
    if (list.length > 1) {
      [list[(i + 1) % list.length], list[(i - 1 + list.length) % list.length]].forEach((n) => (new Image().src = n.src));
    }
  }

  /* ---------- HTML の data-gallery ---------- */
  // 群の画像を集める（同じ名前の data-gallery を、ページの上から順に）
  function galleryImages(name) {
    return [...document.querySelectorAll("[data-gallery]")]
      .filter((el) => el.dataset.gallery === name)
      .flatMap((el) => (el.matches("img") ? [el] : [...el.querySelectorAll("img")]))
      .filter((img, i, all) => all.indexOf(img) === i && ownerName(img) === name);
  }

  const ownerName = (img) => img.closest("[data-gallery]")?.dataset.gallery;

  function itemOf(img) {
    const ratio = img.naturalWidth ? img.naturalWidth / img.naturalHeight : img.width && img.height ? img.width / img.height : 0;
    const src = img.currentSrc || img.src;
    return {
      src,
      full: img.dataset.full ? new URL(img.dataset.full, location.href).href : fullOf(src),
      caption: img.dataset.caption || img.alt || "",
      alt: img.alt || "",
      ratio,
    };
  }

  function openFrom(img) {
    const name = ownerName(img);
    const imgs = galleryImages(name);
    open(imgs.map(itemOf), Math.max(imgs.indexOf(img), 0), img);
  }

  // クリック（タップ）で開く。リンクやボタンの中の画像は、そちらの動きを優先する
  const target = (e) => {
    const img = e.target.closest?.("img");
    return img && ownerName(img) !== undefined && !img.closest("a, button, .lightbox") ? img : null;
  };

  document.addEventListener("click", (e) => {
    const img = target(e);
    if (img) openFrom(img);
  });

  // キーボード：Tab で画像に移動して、Enter / スペースで開く
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const img = target(e);
    if (!img) return;
    e.preventDefault();
    openFrom(img);
  });

  function setup() {
    document.querySelectorAll("[data-gallery]").forEach((el) => {
      (el.matches("img") ? [el] : el.querySelectorAll("img")).forEach((img) => {
        if (img.closest("a, button") || img.hasAttribute("tabindex")) return;
        img.tabIndex = 0;
        img.setAttribute("role", "button");
        img.setAttribute("aria-label", `${img.dataset.caption || img.alt || "画像"}（拡大する）`);
        img.classList.add("is-zoomable");
      });
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", setup);
  else setup();

  window.Lightbox = { open, close };
})();
