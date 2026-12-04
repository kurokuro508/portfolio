const trailCanvas = document.querySelector("#cursor-trail");
const trailContext = trailCanvas?.getContext("2d");
const reducedMotionSetting = window.matchMedia("(prefers-reduced-motion: reduce)");

if (trailCanvas && trailContext && !reducedMotionSetting.matches) {
  const trails = [];
  const lifetime = 2200;
  const riseSpeed = 24;
  const lineWidth = 3 * (96 / 72);
  const maxPixelRatio = 2;
  let previousPointer = null;
  let activeStroke = null;
  let finishTimer = 0;
  let animationFrame = 0;

  function resizeTrailCanvas() {
    const pixelRatio = Math.min(window.devicePixelRatio || 1, maxPixelRatio);
    trailCanvas.width = Math.round(window.innerWidth * pixelRatio);
    trailCanvas.height = Math.round(window.innerHeight * pixelRatio);
    trailContext.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  }

  function requestTrailFrame() {
    if (!animationFrame) animationFrame = requestAnimationFrame(drawTrail);
  }

  function strokePath(points, rise = 0) {
    if (points.length < 2) return;

    trailContext.beginPath();
    trailContext.moveTo(points[0].x, points[0].y - rise);
    for (let index = 1; index < points.length; index += 1) {
      trailContext.lineTo(points[index].x, points[index].y - rise);
    }
    trailContext.stroke();
  }

  function drawTrail(now) {
    animationFrame = 0;
    trailContext.clearRect(0, 0, window.innerWidth, window.innerHeight);
    trailContext.strokeStyle = "#1F5CEB";
    trailContext.lineWidth = lineWidth;
    trailContext.lineCap = "round";
    trailContext.lineJoin = "round";

    if (activeStroke) {
      trailContext.globalAlpha = 0.9;
      strokePath(activeStroke.points);
    }

    for (let index = trails.length - 1; index >= 0; index -= 1) {
      const trail = trails[index];
      const age = now - trail.createdAt;
      if (age >= lifetime) {
        trails.splice(index, 1);
        continue;
      }

      const progress = age / lifetime;
      trailContext.globalAlpha = (1 - progress) ** 1.6;
      strokePath(trail.points, (age / 1000) * riseSpeed);
    }

    trailContext.globalAlpha = 1;
    if (activeStroke || trails.length) requestTrailFrame();
  }

  function finishActiveStroke() {
    clearTimeout(finishTimer);
    if (activeStroke?.points.length > 1) {
      trails.push({ points: activeStroke.points, createdAt: performance.now() });
    }
    activeStroke = null;
    requestTrailFrame();
  }

  window.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch" || !event.isPrimary) return;

    const currentPointer = { x: event.clientX, y: event.clientY };
    if (previousPointer) {
      if (!activeStroke) activeStroke = { points: [previousPointer] };

      const distance = Math.hypot(
        currentPointer.x - previousPointer.x,
        currentPointer.y - previousPointer.y,
      );
      const pieces = Math.max(1, Math.ceil(distance / 4));
      for (let piece = 1; piece <= pieces; piece += 1) {
        const progress = piece / pieces;
        activeStroke.points.push({
          x: previousPointer.x + (currentPointer.x - previousPointer.x) * progress,
          y: previousPointer.y + (currentPointer.y - previousPointer.y) * progress,
        });
      }

      clearTimeout(finishTimer);
      finishTimer = window.setTimeout(finishActiveStroke, 120);
      requestTrailFrame();
    }

    previousPointer = currentPointer;
  });

  window.addEventListener("blur", () => {
    previousPointer = null;
    finishActiveStroke();
  });
  window.addEventListener("resize", resizeTrailCanvas, { passive: true });
  resizeTrailCanvas();
}