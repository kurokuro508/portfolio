// ---------- Selected Works: タブ + ループカルーセル ----------
const tabs = [...document.querySelectorAll(".works-tab")];
const slides = [...document.querySelectorAll(".work-slide")];
const count = slides.length;
let active = 0;

// 中央=0, 右=1, 左=-1（3枚ループ）
const offsetOf = (index) => ((index - active + count + 1) % count) - 1;

const SLIDE_MS = 700; // CSS の .work-slide の --slide-duration（0.7s）と同じ

function setPosition(slide, offset) {
  slide.classList.toggle("is-prev", offset === -1);
  slide.classList.toggle("is-active", offset === 0);
  slide.classList.toggle("is-next", offset === 1);
}

function render(next) {
  const prevOffsets = slides.map((_, i) => offsetOf(i));
  active = (next + count) % count;

  slides.forEach((slide, i) => {
    const offset = offsetOf(i);
    const before = prevOffsets[i];

    // 端から端へ回り込むスライド（左端 → 右端 など）
    // ワープさせると、まだ動いている写真と重なるので：
    //   ・元の位置にある「複製」を画面の外へすべり出させる
    //   ・本物は反対側の画面の外に置いてから、すべり込ませる
    if (Math.abs(offset - before) > 1) {
      const ghost = slide.cloneNode(true);
      ghost.classList.add("is-ghost");
      ghost.setAttribute("aria-hidden", "true");
      ghost.inert = true; // クリック・キーボード操作の対象にしない
      // スクロールで表示するアニメーション（js/reveal.js）を、複製ではやり直さない
      ghost.removeAttribute("data-reveal");
      ghost.classList.remove("is-revealing");
      ghost.style.removeProperty("--reveal-delay");
      slide.after(ghost);
      void ghost.offsetWidth; // 元の位置を確定させてから動かす
      ghost.classList.remove("is-prev", "is-active", "is-next");
      ghost.classList.add(before < 0 ? "is-out-left" : "is-out-right");
      setTimeout(() => ghost.remove(), SLIDE_MS + 100);

      slide.classList.add("is-jump", offset > 0 ? "is-out-right" : "is-out-left"); // 反対側の画面の外へ瞬間移動
      setPosition(slide, offset);
      void slide.offsetWidth;
      slide.classList.remove("is-jump", "is-out-left", "is-out-right"); // そこから所定の位置へ
    } else {
      setPosition(slide, offset);
    }
    slide.setAttribute("aria-hidden", String(offset !== 0));
    slide.querySelectorAll("a").forEach((a) => (a.tabIndex = offset === 0 ? 0 : -1));
  });

  tabs.forEach((tab, i) => {
    const on = i === active;
    tab.classList.toggle("is-active", on);
    tab.setAttribute("aria-selected", String(on));
  });
}

tabs.forEach((tab) => tab.addEventListener("click", () => render(Number(tab.dataset.index))));

// 左右のスライドをクリックしたらそれを中央へ
slides.forEach((slide, i) => {
  slide.querySelector(".work-slide__media")?.addEventListener("click", (event) => {
    if (i !== active) {
      event.preventDefault();
      render(i);
    }
  });
});

// キーボード（タブ上で ← →）
document.querySelector(".works-tabs")?.addEventListener("keydown", (event) => {
  if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
  event.preventDefault();
  render(active + (event.key === "ArrowRight" ? 1 : -1));
  tabs[active].focus();
});

// スワイプ
let touchX = null;
const carousel = document.querySelector(".works-carousel");
carousel?.addEventListener("touchstart", (e) => (touchX = e.touches[0].clientX), { passive: true });
carousel?.addEventListener("touchend", (e) => {
  if (touchX === null) return;
  const dx = e.changedTouches[0].clientX - touchX;
  if (Math.abs(dx) > 40) render(active + (dx < 0 ? 1 : -1));
  touchX = null;
});

// 最初の表示：横にすべらせず、その場に置く（写真はスクロールのフェードインアップで出る）
slides.forEach((slide) => slide.classList.add("is-jump"));
render(0);
void carousel?.offsetWidth; // 位置を確定させてから、動きを戻す
slides.forEach((slide) => slide.classList.remove("is-jump"));

// ---------- セクション見出し: 表示中は青い帯を出し続ける（hero以外） ----------
const labelObserver = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      entry.target.querySelector(".section-label")?.classList.toggle("is-inview", entry.isIntersecting);
    });
  },
  // 見出しが画面の下から1/4あたりまで来たら表示、セクションが画面から出たら戻す
  { rootMargin: "0px 0px -25% 0px" }
);

document.querySelectorAll("main section:not(.hero)").forEach((section) => labelObserver.observe(section));

// Hero 背景の描画は js/hero-grainy.js

// ---------- ヘッダー: Hero 表示中は背景なし、Hero を過ぎたら背景色 ----------
const siteHeader = document.querySelector(".site-header");
const hero = document.querySelector(".hero");
if (siteHeader && hero) {
  let headerObserver;
  const watchHero = () => {
    headerObserver?.disconnect();
    const h = siteHeader.offsetHeight;
    headerObserver = new IntersectionObserver(
      ([entry]) => siteHeader.classList.toggle("is-solid", !entry.isIntersecting),
      { rootMargin: `-${h}px 0px 0px 0px` } // ヘッダーの下に Hero が残っているか
    );
    headerObserver.observe(hero);
  };
  watchHero();
  window.addEventListener("resize", watchHero);
}
