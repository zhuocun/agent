// Runs before first paint. Reads what the last visit stored and marks the
// document so CSS can show the matching welcome without waiting for React.
// Also keeps Enter from inserting a line break until the app can send.
// Shift+Enter still inserts a newline. An Enter that confirms an IME
// candidate is left alone.

// These rules must apply before first paint. They stay in the document so the
// first-load stylesheet does not grow past the CSS budget.
export const PREBOOT_CSS =
  "html[data-preboot-shown] .animate-welcome-enter{animation:none;opacity:1;transform:none}" +
  "html[data-preboot-compact] [data-welcome-first-run],html[data-preboot-unknown] [data-welcome-first-run],html:not([data-app-ready])[data-preboot-compact] [data-welcome-disclosure],html:not([data-app-ready])[data-preboot-unknown] [data-welcome-disclosure],html[data-glass] [data-welcome-suggestions],html:not([data-preboot-temporary]) [data-preboot-temporary-banner],html[data-app-ready] [data-preboot-temporary-banner],html[data-preboot-compact] [data-sidebar-empty-chats],html:not([data-app-ready]) [data-sidebar-empty-chats]{display:none}" +
  "html:not([data-app-ready]) [data-sidebar-account]{visibility:hidden}" +
  "@keyframes olune-preboot-spin{to{transform:rotate(360deg)}}" +
  "html[data-preboot-wait] button[data-preboot-busy]{position:relative}" +
  "html[data-preboot-wait~=sidebar] button[aria-label=\"Open sidebar\"],html[data-preboot-wait~=connect] button[data-welcome-first-run],html[data-preboot-wait~=turn-off] [data-testid=temporary-chat-banner] button,html[data-preboot-wait~=palette] button[aria-label=\"Search and commands\"],html[data-preboot-wait~=new-chat] button[aria-label=\"New chat\"],html[data-preboot-wait~=new-chat] [data-testid=sidebar-new-chat],html[data-preboot-wait~=menu] button[aria-label=\"Chat menu\"],html[data-preboot-wait~=collapse] [data-sidebar-collapse],html[data-preboot-wait~=advanced] [data-testid=sidebar-advanced-search],html[data-preboot-wait~=select] [data-testid=sidebar-select-toggle],html[data-preboot-wait~=collections] [data-testid=sidebar-collections-toggle]{position:relative}" +
  "html[data-preboot-wait~=sidebar] button[aria-label=\"Open sidebar\"]>*,html[data-preboot-wait~=connect] button[data-welcome-first-run]>*,html[data-preboot-wait~=turn-off] [data-testid=temporary-chat-banner] button>*,html[data-preboot-wait~=palette] button[aria-label=\"Search and commands\"]>*,html[data-preboot-wait~=new-chat] button[aria-label=\"New chat\"]>*,html[data-preboot-wait~=new-chat] [data-testid=sidebar-new-chat]>*,html[data-preboot-wait~=menu] button[aria-label=\"Chat menu\"]>*,html[data-preboot-wait~=collapse] [data-sidebar-collapse]>*,html[data-preboot-wait~=advanced] [data-testid=sidebar-advanced-search]>*,html[data-preboot-wait~=select] [data-testid=sidebar-select-toggle]>*,html[data-preboot-wait~=collections] [data-testid=sidebar-collections-toggle]>*{opacity:.28}" +
  "html[data-preboot-wait~=sidebar] button[aria-label=\"Open sidebar\"]:after,html[data-preboot-wait~=connect] button[data-welcome-first-run]:after,html[data-preboot-wait~=turn-off] [data-testid=temporary-chat-banner] button:after,html[data-preboot-wait~=palette] button[aria-label=\"Search and commands\"]:after,html[data-preboot-wait~=new-chat] button[aria-label=\"New chat\"]:after,html[data-preboot-wait~=new-chat] [data-testid=sidebar-new-chat]:after,html[data-preboot-wait~=menu] button[aria-label=\"Chat menu\"]:after,html[data-preboot-wait~=collapse] [data-sidebar-collapse]:after,html[data-preboot-wait~=advanced] [data-testid=sidebar-advanced-search]:after,html[data-preboot-wait~=select] [data-testid=sidebar-select-toggle]:after,html[data-preboot-wait~=collections] [data-testid=sidebar-collections-toggle]:after{content:\"\";position:absolute;inset:0;margin:auto;width:14px;height:14px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:olune-preboot-spin .7s linear infinite}" +
  "@media (prefers-reduced-motion:reduce){html[data-preboot-wait] button:after{animation:none;border-right-color:currentColor;opacity:.7}}" +
  "html[data-preboot-draft]:not([data-app-ready]) [data-testid=composer-send]{opacity:1;background:var(--brand-fill);color:var(--brand-foreground)}" +
  "html[data-preboot-draft]:not([data-app-ready]) .group\\/composer::after{content:var(--olune-preboot-tokens);display:block;margin-top:.25rem;max-height:0;overflow:hidden;padding:0 .5rem;text-align:right;opacity:0;font-family:var(--font-mono);font-size:.8125rem;line-height:1.375;font-variant-numeric:tabular-nums;color:var(--muted-foreground)}" +
  "@media (min-width:768px){html[data-preboot-draft]:not([data-app-ready]) .group\\/composer::after{font-size:var(--text-2xs)}}" +
  "@media (hover:none){html[data-preboot-draft]:not([data-app-ready]) .group\\/composer::after{max-height:2rem;opacity:1}}" +
  "html[data-preboot-draft]:not([data-app-ready]) .group\\/composer:focus-within::after{max-height:2rem;opacity:1}" +
  "html[data-preboot-draft] [data-testid=cost-estimate]{transition:none}" +
  "html[data-ap] [data-preboot-greeting]{min-height:var(--gh)}" +
  "#composer-input{min-height:var(--dh)}";

export type PrebootAction =
  | "sidebar"
  | "connect"
  | "turn-off"
  | "palette"
  | "new-chat"
  | "menu"
  | "collapse"
  | "advanced"
  | "select"
  | "collections";

const PREBOOT_ACTIONS_KEY = "__olunePrebootActions";
const PREBOOT_STATUS_ID = "olune-preboot-status";

let pendingPrebootActions: PrebootAction[] | null = null;

export function takePrebootActions(): PrebootAction[] {
  if (typeof window === "undefined") return [];
  if (pendingPrebootActions) return pendingPrebootActions;
  const host = window as Window & { [PREBOOT_ACTIONS_KEY]?: unknown };
  const queued = host[PREBOOT_ACTIONS_KEY];
  host[PREBOOT_ACTIONS_KEY] = [];
  pendingPrebootActions = Array.isArray(queued)
    ? queued.filter(isPrebootAction)
    : [];
  return pendingPrebootActions;
}

// Taps queued after the queue was taken. The app is rendered but not yet
// committed then, which lasts as long as React holds the commit.
export function takeLatePrebootActions(): PrebootAction[] {
  const host = window as Window & { [PREBOOT_ACTIONS_KEY]?: unknown };
  const queued = host[PREBOOT_ACTIONS_KEY];
  host[PREBOOT_ACTIONS_KEY] = [];
  return Array.isArray(queued) ? queued.filter(isPrebootAction) : [];
}

export function clearPrebootActions(): void {
  pendingPrebootActions = [];
  if (typeof window === "undefined") return;
  const host = window as Window & { [PREBOOT_ACTIONS_KEY]?: unknown };
  host[PREBOOT_ACTIONS_KEY] = [];
}

export function applyPrebootWaitingAria(): void {
  if (typeof document === "undefined") return;
  const waits = document.documentElement.getAttribute("data-preboot-wait");
  if (!waits) return;
  for (const action of waits.split(/\s+/).filter(isPrebootAction)) {
    const button = findPrebootWaitButton(action);
    if (!button) continue;
    button.setAttribute("aria-busy", "true");
    button.setAttribute("data-preboot-busy", action);
  }
}

export function currentPrebootWaits(): PrebootAction[] {
  if (typeof document === "undefined") return [];
  const waits = document.documentElement.getAttribute("data-preboot-wait");
  if (!waits) return [];
  return waits.split(/\s+/).filter(isPrebootAction);
}

export function settlePrebootWait(action: PrebootAction): void {
  if (typeof document === "undefined") return;
  const remaining = currentPrebootWaits().filter((wait) => wait !== action);
  const button = findPrebootWaitButton(action);
  if (button) {
    button.removeAttribute("aria-busy");
    button.removeAttribute("data-preboot-busy");
  }
  if (remaining.length === 0) {
    clearPrebootWaiting();
    return;
  }
  document.documentElement.setAttribute("data-preboot-wait", remaining.join(" "));
}

export function clearPrebootWaiting(): void {
  if (typeof document === "undefined") return;
  document.documentElement.removeAttribute("data-preboot-wait");
  for (const node of document.querySelectorAll("[data-preboot-busy]")) {
    node.removeAttribute("aria-busy");
    node.removeAttribute("data-preboot-busy");
  }
  const live = document.getElementById(PREBOOT_STATUS_ID);
  if (live) live.textContent = "";
  if (typeof window === "undefined") return;
  const host = window as Window & { __olunePrebootWaits?: unknown };
  host.__olunePrebootWaits = [];
}

function dialogNamed(name: string): boolean {
  for (const node of document.querySelectorAll('[role="dialog"]')) {
    const label = node.getAttribute("aria-label");
    if (label === name) return true;
    const labelledBy = node.getAttribute("aria-labelledby");
    if (labelledBy) {
      const title = document.getElementById(labelledBy);
      if ((title?.textContent ?? "").includes(name)) return true;
    }
    if ((node.textContent ?? "").includes(name)) return true;
  }
  return false;
}

export function prebootActionResultVisible(action: PrebootAction): boolean {
  if (typeof document === "undefined") return false;
  switch (action) {
    case "sidebar":
      return dialogNamed("Navigation") || dialogNamed("Chats");
    case "connect":
      return dialogNamed("Settings");
    case "palette":
      return dialogNamed("Command palette");
    case "advanced":
      return dialogNamed("Search history");
    case "menu":
      return document.querySelector('[role="menu"]') !== null;
    case "turn-off":
      return document.querySelector('[data-testid="temporary-chat-banner"]') === null;
    case "new-chat":
    case "collapse":
    case "select":
    case "collections":
      return document.documentElement.hasAttribute("data-app-ready");
    default: {
      const exhaustive: never = action;
      throw new Error(exhaustive);
    }
  }
}

export function findPrebootWaitButton(action: PrebootAction): HTMLElement | null {
  switch (action) {
    case "sidebar":
      return document.querySelector('button[aria-label="Open sidebar"]');
    case "connect":
      return document.querySelector("[data-welcome-first-run]");
    case "turn-off": {
      const banner = document.querySelector(
        '[data-testid="temporary-chat-banner"]',
      );
      if (!banner) return null;
      for (const button of banner.querySelectorAll("button")) {
        if ((button.textContent ?? "").includes("Turn off")) return button;
      }
      return null;
    }
    case "palette":
      return document.querySelector('button[aria-label="Search and commands"]');
    case "new-chat":
      return document.querySelector(
        'button[aria-label="New chat"],[data-testid="sidebar-new-chat"]',
      );
    case "menu":
      return document.querySelector('button[aria-label="Chat menu"]');
    case "collapse":
      return document.querySelector("[data-sidebar-collapse]");
    case "advanced":
      return document.querySelector('[data-testid="sidebar-advanced-search"]');
    case "select":
      return document.querySelector('[data-testid="sidebar-select-toggle"]');
    case "collections":
      return document.querySelector(
        '[data-testid="sidebar-collections-toggle"]',
      );
    default: {
      const exhaustive: never = action;
      throw new Error(exhaustive);
    }
  }
}

export function dropPrebootActions(): void {
  clearPrebootActions();
  clearPrebootWaiting();
}

function isPrebootAction(value: unknown): value is PrebootAction {
  return (
    value === "sidebar" ||
    value === "connect" ||
    value === "turn-off" ||
    value === "palette" ||
    value === "new-chat" ||
    value === "menu" ||
    value === "collapse" ||
    value === "advanced" ||
    value === "select" ||
    value === "collections"
  );
}

export function takePrebootSearch(): string {
  if (typeof window === "undefined") return "";
  const host = window as Window & { __olunePrebootSearch?: unknown };
  return typeof host.__olunePrebootSearch === "string"
    ? host.__olunePrebootSearch
    : "";
}

export const PREBOOT_BOOT = `(function(){try{var r=document.documentElement;var session="";try{var cm=document.cookie.match(/(?:^|; )olune.draftOwner=([^;]*)/);if(cm)session=cm[1]}catch(e){}var storedOwner="";try{storedOwner=localStorage.getItem("olune.draftOwner")||""}catch(e){}var owned=!!(session&&storedOwner&&session===storedOwner);var account=storedOwner.indexOf("account:")===0;var pendingName="";var pendingDraft="";var known=false;if(owned){try{var raw=localStorage.getItem("olune.preboot");if(raw){var h=JSON.parse(raw);if(h&&typeof h.hasChats==="boolean"&&typeof h.temporary==="boolean"){known=true;if(h.hasChats)r.setAttribute("data-preboot-compact","");else r.setAttribute("data-preboot-first-run","");if(h.temporary)r.setAttribute("data-preboot-temporary","");if(account){if(h.greetingName)pendingName=String(h.greetingName)}else{if(h.greetingName)r.setAttribute("data-preboot-name",String(h.greetingName));if(h.accountName)r.setAttribute("data-preboot-account",String(h.accountName));}}}}catch(e){}}if(!known){var returning=false;try{returning=owned&&!!localStorage.getItem("olune.draftUserId")}catch(e){}if(returning)r.setAttribute("data-preboot-unknown","");else r.setAttribute("data-preboot-first-run","")}var draft="";if(owned){try{draft=localStorage.getItem("olune.prebootDraft")||""}catch(e){}if(!draft){try{var map=JSON.parse(localStorage.getItem("olune.draftFallbacks")||"{}");if(map){for(var k in map){var row=map[k];if(row&&row.owner===storedOwner&&row.slot==="__new_chat__"&&!row.deleted&&row.text){draft=row.text;break}}}}catch(e){}}}if(account&&owned){pendingDraft=draft;draft="";r.setAttribute("data-ap","");if(pendingDraft){r.setAttribute("data-preboot-draft","");r.style.setProperty("--olune-preboot-tokens",'"'+Math.ceil(pendingDraft.replace(/^\\s+|\\s+$/g,"").length/4)+' tokens in"')}}if(draft)r.setAttribute("data-preboot-draft","");r.setAttribute("data-preboot-shown","");var fill=function(){if(r.hasAttribute("data-app-ready")){r.removeAttribute("data-ap");if(r.style.getPropertyValue("--olune-preboot-tokens"))r.style.removeProperty("--olune-preboot-tokens");return}if((pendingName||pendingDraft)&&!r.hasAttribute("data-ap")){r.removeAttribute("data-preboot-draft");r.style.removeProperty("--dh");pendingName="";pendingDraft="";return}if(r.hasAttribute("data-ap")){var buttons=document.querySelectorAll("button");for(var bi=0;bi<buttons.length;bi++){if((buttons[bi].textContent||"").indexOf("Try again")>=0){r.removeAttribute("data-ap");break}}}if(r.hasAttribute("data-ap")){var heading=document.querySelector("[data-preboot-greeting]");if(heading){if(pendingName&&!r.style.getPropertyValue("--gh")){heading.textContent="Got an idea, "+pendingName+"?";r.style.setProperty("--gh",heading.offsetHeight+"px")}if(heading.textContent)heading.textContent=""}var pendingField=document.getElementById("composer-input");if(pendingField&&pendingDraft&&!r.hasAttribute("data-preboot-typed")&&!r.style.getPropertyValue("--dh")){pendingField.value=pendingDraft;pendingField.style.height="auto";pendingField.style.height=Math.min(pendingField.scrollHeight,200)+"px";var box=pendingField.offsetHeight;pendingField.value="";pendingField.style.height="";r.style.setProperty("--dh",box+"px")}return}var field=document.getElementById("composer-input");if(field&&draft&&!field.value)field.value=draft;var name=r.getAttribute("data-preboot-name");if(name){var heading=document.querySelector("[data-preboot-greeting]");var greet="Got an idea, "+name+"?";if(heading&&heading.textContent!==greet)heading.textContent=greet}if(draft&&!r.style.getPropertyValue("--olune-preboot-tokens"))r.style.setProperty("--olune-preboot-tokens",'"'+Math.ceil(draft.replace(/^\\s+|\\s+$/g,"").length/4)+' tokens in"')};fill();document.addEventListener("DOMContentLoaded",fill);try{var obs=new MutationObserver(function(){fill();if(r.hasAttribute("data-app-ready"))obs.disconnect()});obs.observe(r,{childList:true,subtree:true,attributes:true})}catch(e){}document.addEventListener("keydown",function(e){if(r.hasAttribute("data-app-ready"))return;if(e.key!=="Enter"||e.shiftKey)return;if(e.isComposing||e.keyCode===229)return;var t=e.target;if(!t||t.id!=="composer-input")return;e.preventDefault()},true);var findWait=function(action){if(action==="sidebar")return document.querySelector('button[aria-label="Open sidebar"]');if(action==="connect")return document.querySelector("[data-welcome-first-run]");if(action==="turn-off"){var banner=document.querySelector("[data-testid=temporary-chat-banner]");if(!banner)return null;var buttons=banner.querySelectorAll("button");for(var i=0;i<buttons.length;i++){if((buttons[i].textContent||"").indexOf("Turn off")>=0)return buttons[i]}return null}if(action==="palette")return document.querySelector('button[aria-label="Search and commands"]');if(action==="new-chat")return document.querySelector('button[aria-label="New chat"],[data-testid="sidebar-new-chat"]');if(action==="menu")return document.querySelector('button[aria-label="Chat menu"]');if(action==="collapse")return document.querySelector("[data-sidebar-collapse]");if(action==="advanced")return document.querySelector('[data-testid="sidebar-advanced-search"]');if(action==="select")return document.querySelector('[data-testid="sidebar-select-toggle"]');if(action==="collections")return document.querySelector('[data-testid="sidebar-collections-toggle"]');return null};var announce=function(btn){var live=document.getElementById("olune-preboot-status");if(!live){live=document.createElement("div");live.id="olune-preboot-status";live.setAttribute("role","status");live.setAttribute("aria-live","polite");live.setAttribute("aria-atomic","true");live.style.cssText="position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0";(document.body||r).appendChild(live)}var name=(btn.getAttribute("aria-label")||btn.textContent||"Control").replace(/\\s+/g," ").trim();if(live.textContent===name+" waiting")return;live.textContent=name+" waiting"};var markWait=function(btn,action){var cur=r.getAttribute("data-preboot-wait")||"";if((" "+cur+" ").indexOf(" "+action+" ")<0)r.setAttribute("data-preboot-wait",cur?cur+" "+action:action);if(r.hasAttribute("data-preboot-hydrated")){btn.setAttribute("aria-busy","true");btn.setAttribute("data-preboot-busy",action)}announce(btn)};var loadAction=function(action){var load=window.__oluneLoadPrebootAction;if(typeof load==="function")load(action)};document.addEventListener("click",function(e){if(r.hasAttribute("data-app-ready"))return;var t=e.target;if(!t||!t.closest)return;var btn=t.closest("button");if(!btn||btn.disabled)return;var action=null;var label=btn.getAttribute("aria-label");if(label==="Open sidebar")action="sidebar";else if(btn.hasAttribute("data-welcome-first-run"))action="connect";else if(btn.closest("[data-testid=temporary-chat-banner]")&&(btn.textContent||"").indexOf("Turn off")>=0)action="turn-off";else if(label==="Search and commands")action="palette";else if(label==="New chat"||btn.getAttribute("data-testid")==="sidebar-new-chat")action="new-chat";else if(label==="Chat menu")action="menu";else if(btn.hasAttribute("data-sidebar-collapse"))action="collapse";else if(btn.getAttribute("data-testid")==="sidebar-advanced-search")action="advanced";else if(btn.getAttribute("data-testid")==="sidebar-select-toggle")action="select";else if(btn.getAttribute("data-testid")==="sidebar-collections-toggle")action="collections";if(!action)return;e.preventDefault();e.stopPropagation();var q=window.__olunePrebootActions;if(!q){q=[];window.__olunePrebootActions=q}q.push(action);var waits=window.__olunePrebootWaits;if(!waits){waits=[];window.__olunePrebootWaits=waits}waits.push(action);markWait(btn,action);loadAction(action)},true);document.addEventListener("input",function(e){if(r.hasAttribute("data-app-ready"))return;var t=e.target;if(!t)return;if(t.id==="composer-input"){r.setAttribute("data-preboot-typed","");return}if(t.getAttribute("aria-label")!=="Search conversations")return;window.__olunePrebootSearch=t.value},true);document.addEventListener("compositionstart",function(e){var t=e.target;if(t&&t.id==="composer-input")window.__oluneComposerComposing=1},true);document.addEventListener("compositionend",function(e){var t=e.target;if(!t||t.id!=="composer-input")return;window.__oluneComposerComposing=0;var p=window.__olunePrebootCombine;if(typeof p==="function"){window.__olunePrebootCombine=null;p()}},true)}catch(e){}})();`;
