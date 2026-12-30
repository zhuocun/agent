/* Loaded only when the glass flag is on. Keep in step with glass-look.ts. */
(function () {
  if (window.__oluneGlassRuntime) return;
  window.__oluneGlassRuntime = true;

  function media(query) {
    return window.matchMedia(query).matches;
  }

  function applyLook() {
    var root = document.documentElement;
    if (!root.hasAttribute("data-glass")) return;
    var dark = root.classList.contains("dark");
    root.classList.toggle("rt", media("(prefers-reduced-transparency: reduce)"));
    root.classList.toggle("ic", media("(prefers-contrast: more)"));
    root.classList.toggle("rm", media("(prefers-reduced-motion: reduce)"));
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
