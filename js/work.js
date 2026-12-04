// 作品ページ（works/*.html）用
// セクション見出し（-PROCESS など）：画面に入っている間は青い帯を出す（トップページと同じ動き）
const labelObserver = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      entry.target.querySelector(".section-label")?.classList.toggle("is-inview", entry.isIntersecting);
    });
  },
  // 見出しが画面の下から1/4あたりまで来たら表示、セクションが画面から出たら戻す
  { rootMargin: "0px 0px -25% 0px" }
);

document.querySelectorAll("main section").forEach((section) => {
  if (section.querySelector(".section-label")) labelObserver.observe(section);
});
