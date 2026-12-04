const canvas = document.querySelector("#background-canvas");

if (canvas) {
  const context = canvas.getContext("2d");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const isMobile = () => window.matchMedia("(max-width: 700px)").matches;

  let width = 0;
  let height = 0;
  let pixelRatio = 1;
  let animationFrame = null;
  let isVisible = true;

  function resize() {
    pixelRatio = Math.min(window.devicePixelRatio || 1, isMobile() ? 1 : 1.5);
    width = window.innerWidth;
    height = window.innerHeight;

    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    draw(performance.now());
  }

  function draw(time) {
    if (!context || !isVisible) return;

    context.clearRect(0, 0, width, height);
    context.fillStyle = "#f6f5f5";
    context.fillRect(0, 0, width, height);

    if (!reducedMotion.matches) {
      const seconds = time * 0.00008;
      const x = width * (0.72 + Math.sin(seconds) * 0.035);
      const y = height * (0.32 + Math.cos(seconds * 0.7) * 0.045);
      const radius = Math.max(width, height) * (isMobile() ? 0.38 : 0.48);

      const glow = context.createRadialGradient(x, y, 0, x, y, radius);
      glow.addColorStop(0, "rgba(190, 205, 214, 0.28)");
      glow.addColorStop(0.45, "rgba(215, 218, 218, 0.14)");
      glow.addColorStop(1, "rgba(246, 245, 245, 0)");
      context.fillStyle = glow;
      context.fillRect(0, 0, width, height);

      context.globalAlpha = 0.035;
      context.fillStyle = "#031f3f";

      const step = isMobile() ? 16 : 12;
      for (let yOffset = 0; yOffset < height; yOffset += step) {
        for (let xOffset = 0; xOffset < width; xOffset += step) {
          const noise = ((xOffset * 17 + yOffset * 31 + Math.floor(time / 120)) % 29) / 29;
          if (noise > 0.82) {
            context.fillRect(xOffset, yOffset, 0.7, 0.7);
          }
        }
      }
      context.globalAlpha = 1;
    }
  }

  function animate(time) {
    draw(time);
    animationFrame = requestAnimationFrame(animate);
  }

  function updateVisibility() {
    isVisible = document.visibilityState === "visible";

    if (isVisible && !reducedMotion.matches) {
      if (!animationFrame) animationFrame = requestAnimationFrame(animate);
    } else if (animationFrame) {
      cancelAnimationFrame(animationFrame);
      animationFrame = null;
      draw(performance.now());
    }
  }

  window.addEventListener("resize", resize, { passive: true });
  document.addEventListener("visibilitychange", updateVisibility);
  reducedMotion.addEventListener?.("change", updateVisibility);

  resize();
  updateVisibility();
}
