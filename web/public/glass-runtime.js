/* Loaded only when the glass flag is on. Keep in step with glass-look.ts and glass-type.ts. */
(function () {
  if (window.__oluneGlassRuntime) return;
  window.__oluneGlassRuntime = true;

  var TYPE = {
    XS: [31, 38, 25, 31, 19, 24, 17, 22, 14, 19, 13, 18, 12, 16, 12, 16, 11, 13],
    S: [32, 39, 26, 32, 20, 25, 18, 23, 15, 20, 14, 19, 13, 18, 12, 16, 11, 13],
    M: [33, 40, 27, 33, 21, 26, 19, 24, 16, 21, 15, 20, 14, 19, 12, 16, 11, 13],
    L: [34, 41, 28, 34, 22, 28, 20, 25, 17, 22, 16, 21, 15, 20, 13, 18, 12, 16],
    XL: [36, 43, 30, 37, 24, 30, 22, 28, 19, 24, 18, 23, 17, 22, 15, 20, 14, 19],
    XXL: [38, 46, 32, 39, 26, 32, 24, 30, 21, 26, 20, 25, 19, 24, 17, 22, 16, 21],
    XXXL: [40, 48, 34, 41, 28, 34, 26, 32, 23, 29, 22, 28, 21, 28, 19, 24, 18, 23],
    AX1: [44, 52, 38, 46, 34, 41, 31, 38, 28, 34, 26, 32, 25, 31, 23, 29, 22, 28],
    AX2: [48, 57, 43, 51, 39, 47, 37, 44, 33, 40, 32, 39, 30, 37, 27, 33, 26, 32],
    AX3: [52, 61, 48, 57, 44, 52, 43, 51, 40, 48, 38, 46, 36, 43, 33, 40, 32, 39],
    AX4: [56, 66, 53, 62, 50, 59, 49, 58, 47, 56, 44, 52, 42, 50, 38, 46, 37, 44],
    AX5: [60, 70, 58, 68, 56, 66, 55, 65, 53, 62, 51, 60, 49, 58, 44, 52, 43, 51],
  };
  var PTR = [26, 32, 23, 29, 19, 25, 17, 23, 15, 22, 14, 20, 13, 18, 12, 16, 11, 14];
  var KEYS = ["lt", "t1", "t2", "t3", "hl", "co", "sh", "fn", "c1"];
  var STEPS = Object.keys(TYPE);

  function media(query) {
    return window.matchMedia(query).matches;
  }

  function isStep(value) {
    return STEPS.indexOf(value) !== -1;
  }

  function readIosBodyTextStep() {
    if (!/iP(hone|od)/.test(navigator.userAgent)) return null;
    var probe = document.createElement("span");
    probe.textContent = "x";
    probe.style.cssText = "font:-apple-system-body;position:absolute;visibility:hidden";
    document.body.appendChild(probe);
    var size = Math.round(parseFloat(getComputedStyle(probe).fontSize));
    probe.remove();
    for (var i = 0; i < STEPS.length; i += 1) {
      if (TYPE[STEPS[i]][8] === size) return STEPS[i];
    }
    return null;
  }

  function applyType(step, pointer) {
    var ratio = TYPE[step][8] / 17;
    var scale = pointer
      ? PTR.map(function (value) {
          return Math.round(value * ratio);
        })
      : TYPE[step];
    var style = document.documentElement.style;
    KEYS.forEach(function (key, index) {
      style.setProperty("--" + key, scale[index * 2] + "px");
      style.setProperty("--" + key + "-l", scale[index * 2 + 1] + "px");
    });
    style.setProperty("--bd", scale[8] + "px");
    style.setProperty("--bd-l", scale[9] + "px");
    style.setProperty("--cbd", Math.min(scale[8], 23) + "px");
    style.setProperty("--cbd-l", Math.min(scale[9], 29) + "px");
    document.documentElement.classList.toggle("ax", step.indexOf("AX") === 0);
  }

  function applyLook() {
    var root = document.documentElement;
    if (!root.hasAttribute("data-glass")) return;
    var dark = root.classList.contains("dark");
    root.classList.toggle("rt", media("(prefers-reduced-transparency: reduce)"));
    root.classList.toggle("ic", media("(prefers-contrast: more)"));
    root.classList.toggle("rm", media("(prefers-reduced-motion: reduce)"));
    var params = new URLSearchParams(window.location.search);
    var queryText = params.get("text");
    var kept = root.dataset.glassText || null;
    var step =
      (isStep(queryText) ? queryText : null) ||
      (isStep(kept) ? kept : null) ||
      readIosBodyTextStep() ||
      "L";
    root.dataset.glassText = step;
    var pointer =
      window.innerWidth >= 768 &&
      window.innerHeight >= 480 &&
      !media("(hover: none), (pointer: coarse)");
    applyType(step, pointer);
    var theme = document.querySelector('meta[name="theme-color"]:not([media])');
    if (theme) theme.setAttribute("content", dark ? "#000000" : "#f3f4f8");
  }

  function pictures() {
    var visible = Array.prototype.some.call(
      document.querySelectorAll(".md img, .chat-md img"),
      function (img) {
        var box = img.getBoundingClientRect();
        return box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < window.innerHeight;
      },
    );
    document.documentElement.classList.toggle("pic", visible);
  }

  var seen = typeof WeakSet === "function" ? new WeakSet() : null;
  var picIo = new IntersectionObserver(function () {
    pictures();
  });
  function watchImages() {
    var imgs = document.querySelectorAll(".md img, .chat-md img");
    for (var i = 0; i < imgs.length; i += 1) {
      if (seen && seen.has(imgs[i])) continue;
      if (seen) seen.add(imgs[i]);
      picIo.observe(imgs[i]);
    }
    pictures();
  }

  var queries = [
    "(prefers-color-scheme: dark)",
    "(prefers-reduced-transparency: reduce)",
    "(prefers-contrast: more)",
    "(prefers-reduced-motion: reduce)",
    "(hover: none)",
    "(pointer: coarse)",
  ].map(function (query) {
    return window.matchMedia(query);
  });
  queries.forEach(function (query) {
    query.addEventListener("change", applyLook);
  });
  window.addEventListener("resize", applyLook);
  var observer = new MutationObserver(watchImages);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("scroll", pictures, true);
  document.addEventListener("load", watchImages, true);
  var dark = document.documentElement.classList.contains("dark");
  var darkObserver = new MutationObserver(function () {
    var next = document.documentElement.classList.contains("dark");
    if (next === dark) return;
    dark = next;
    applyLook();
  });
  darkObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
  watchImages();
  applyLook();
})();
