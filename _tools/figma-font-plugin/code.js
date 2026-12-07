// =========================================================
// Figma プラグイン「Kosugi + Aptos にそろえる」
// 今開いているページの文字をすべて、
//   ・日本語（ひらがな・カタカナ・漢字・全角の記号）→ Kosugi Regular
//   ・それ以外（英数字・半角の記号）→ Aptos（元の太さにいちばん近い太さ）
// に変える。Aptos はパソコンに入っているものを使うので、Figma のデスクトップアプリで動かす
// =========================================================

const KOSUGI = { family: "Kosugi", style: "Regular" };

// 日本語の文字
const isJa = (ch) => /[　-〿぀-ゟ゠-ヿㇰ-ㇿ㐀-䶿一-鿿豈-﫿＀-￯]/.test(ch);

// 太さの名前 → 数字
function weightOf(style) {
  const s = style.toLowerCase().replace(/[\s_-]/g, "");
  if (s.includes("thin") || s.includes("hairline")) return 100;
  if (s.includes("extralight") || s.includes("ultralight")) return 200;
  if (s.includes("light")) return 300;
  if (s.includes("medium")) return 500;
  if (s.includes("semibold") || s.includes("demibold")) return 600;
  if (s.includes("extrabold") || s.includes("ultrabold")) return 800;
  if (s.includes("black") || s.includes("heavy")) return 900;
  if (s.includes("bold")) return 700;
  return 400;
}

async function main() {
  // パソコンに入っている Aptos の太さを調べる（斜体・Display・Narrow などは使わない）
  const fonts = await figma.listAvailableFontsAsync();
  const aptos = fonts
    .map((f) => f.fontName)
    .filter((f) => f.family === "Aptos" && !/italic|display|narrow|serif|mono/i.test(f.style))
    .map((f) => ({ font: f, weight: weightOf(f.style) }));
  if (!aptos.length) {
    figma.closePlugin("Aptos が見つかりませんでした。Figma のデスクトップアプリで開いているか確認してください");
    return;
  }

  // 元の太さにいちばん近い Aptos（同じくらいなら細いほう。500 → Regular）
  const aptosFor = (style) => {
    const w = weightOf(style);
    return aptos.slice().sort((a, b) => Math.abs(a.weight - w) - Math.abs(b.weight - w) || a.weight - b.weight)[0].font;
  };

  await figma.loadFontAsync(KOSUGI);
  for (const a of aptos) await figma.loadFontAsync(a.font);

  const loaded = new Set();
  let changed = 0;
  const failed = [];

  for (const node of figma.currentPage.findAllWithCriteria({ types: ["TEXT"] })) {
    try {
      const segs = node.getStyledTextSegments(["fontName"]);
      // 今使われているフォントを読み込む（読み込まないと書きかえられない）
      for (const s of segs) {
        const key = s.fontName.family + "|" + s.fontName.style;
        if (!loaded.has(key)) {
          await figma.loadFontAsync(s.fontName);
          loaded.add(key);
        }
      }
      let touched = false;
      for (const s of segs) {
        // 同じフォントの範囲の中を、日本語と、それ以外に分けて変える
        let i = s.start;
        while (i < s.end) {
          const ja = isJa(node.characters[i]);
          let j = i;
          while (j < s.end && isJa(node.characters[j]) === ja) j++;
          const target = ja ? KOSUGI : aptosFor(s.fontName.style);
          if (s.fontName.family !== target.family || s.fontName.style !== target.style) {
            node.setRangeFontName(i, j, target);
            touched = true;
          }
          i = j;
        }
      }
      if (touched) changed++;
    } catch (e) {
      failed.push(node.name);
    }
  }

  figma.closePlugin(
    `${changed} 個の文字を Kosugi / Aptos に変えました` +
      (failed.length ? `（変えられなかったもの ${failed.length} 個：${failed.slice(0, 3).join("、")}…）` : "")
  );
}

main().catch((e) => figma.closePlugin("エラー：" + e.message));
