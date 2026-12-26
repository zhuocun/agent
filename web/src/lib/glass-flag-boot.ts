// Inline boot. Runs before paint so a flagged review load can attach the
// on-demand stylesheet without flashing the current design. Flag off: no
// attribute, no stylesheet, no extra request.
export const GLASS_FLAG_BOOT = `(function(){try{var q=new URLSearchParams(location.search).get("glass");if(q==="1")localStorage.setItem("olune.glass","1");if(q==="0")localStorage.removeItem("olune.glass");var on=q==="1"||(q!=="0"&&localStorage.getItem("olune.glass")==="1");if(!on)return;document.documentElement.setAttribute("data-glass","");var l=document.createElement("link");l.rel="stylesheet";l.href="/glass.css";l.setAttribute("data-glass-css","");document.head.appendChild(l)}catch(e){}})();`;
