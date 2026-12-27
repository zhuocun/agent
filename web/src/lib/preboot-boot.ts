// Runs before first paint. Reads what the last visit stored and marks the
// document so CSS can show the matching welcome without waiting for React.
// Also keeps Enter from inserting a line break until the app can send.
// Shift+Enter still inserts a newline. An Enter that confirms an IME
// candidate is left alone.

// These rules must apply before first paint. They stay in the document so the
// first-load stylesheet does not grow past the CSS budget.
export const PREBOOT_CSS =
  "html[data-preboot-shown] .animate-welcome-enter{animation:none;opacity:1;transform:none}" +
  "html[data-preboot-compact] [data-welcome-first-run],html[data-preboot-unknown] [data-welcome-first-run],html[data-preboot-compact] [data-welcome-disclosure],html[data-preboot-unknown] [data-welcome-disclosure],html[data-glass] [data-welcome-suggestions],html:not([data-preboot-temporary]) [data-preboot-temporary-banner],html[data-app-ready] [data-preboot-temporary-banner],html[data-preboot-compact] [data-sidebar-empty-chats],html:not([data-app-ready]) [data-sidebar-empty-chats]{display:none}" +
  "html:not([data-app-ready]) [data-sidebar-account]{visibility:hidden}";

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

export function clearPrebootActions(): void {
  pendingPrebootActions = [];
  if (typeof window === "undefined") return;
  const host = window as Window & { [PREBOOT_ACTIONS_KEY]?: unknown };
  host[PREBOOT_ACTIONS_KEY] = [];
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

export const PREBOOT_BOOT = `(function(){try{var r=document.documentElement;var known=false;try{var raw=localStorage.getItem("olune.preboot");if(raw){var h=JSON.parse(raw);if(h&&typeof h.hasChats==="boolean"&&typeof h.temporary==="boolean"){known=true;if(h.hasChats)r.setAttribute("data-preboot-compact","");else r.setAttribute("data-preboot-first-run","");if(h.temporary)r.setAttribute("data-preboot-temporary","");if(h.greetingName)r.setAttribute("data-preboot-name",String(h.greetingName));if(h.accountName)r.setAttribute("data-preboot-account",String(h.accountName));}}}catch(e){}if(!known){var returning=false;try{returning=!!localStorage.getItem("olune.draftUserId")}catch(e){}if(returning)r.setAttribute("data-preboot-unknown","");else r.setAttribute("data-preboot-first-run","")}var draft="";try{draft=localStorage.getItem("olune.prebootDraft")||""}catch(e){}if(!draft){try{var map=JSON.parse(localStorage.getItem("olune.draftFallbacks")||"{}");var owner=localStorage.getItem("olune.draftOwner");if(owner&&map){for(var k in map){var row=map[k];if(row&&row.owner===owner&&row.slot==="__new_chat__"&&!row.deleted&&row.text){draft=row.text;break}}}}catch(e){}}r.setAttribute("data-preboot-shown","");var fill=function(){var field=document.getElementById("composer-input");if(field&&draft&&!field.value)field.value=draft;var name=r.getAttribute("data-preboot-name");if(name){var heading=document.querySelector("[data-preboot-greeting]");if(heading)heading.textContent="Got an idea, "+name+"?"}};if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",fill);else fill();document.addEventListener("keydown",function(e){if(r.hasAttribute("data-app-ready"))return;if(e.key!=="Enter"||e.shiftKey)return;if(e.isComposing||e.keyCode===229)return;var t=e.target;if(!t||t.id!=="composer-input")return;e.preventDefault()},true);document.addEventListener("click",function(e){if(r.hasAttribute("data-app-ready"))return;var t=e.target;if(!t||!t.closest)return;var btn=t.closest("button");if(!btn||btn.disabled)return;var action=null;var label=btn.getAttribute("aria-label");if(label==="Open sidebar")action="sidebar";else if(btn.hasAttribute("data-welcome-first-run"))action="connect";else if(btn.closest("[data-testid=temporary-chat-banner]")&&(btn.textContent||"").indexOf("Turn off")>=0)action="turn-off";else if(label==="Search and commands")action="palette";else if(label==="New chat"||btn.getAttribute("data-testid")==="sidebar-new-chat")action="new-chat";else if(label==="Chat menu")action="menu";else if(btn.hasAttribute("data-sidebar-collapse"))action="collapse";else if(btn.getAttribute("data-testid")==="sidebar-advanced-search")action="advanced";else if(btn.getAttribute("data-testid")==="sidebar-select-toggle")action="select";else if(btn.getAttribute("data-testid")==="sidebar-collections-toggle")action="collections";if(!action)return;e.preventDefault();e.stopPropagation();var q=window.__olunePrebootActions;if(!q){q=[];window.__olunePrebootActions=q}q.push(action)},true);document.addEventListener("input",function(e){if(r.hasAttribute("data-app-ready"))return;var t=e.target;if(!t||t.getAttribute("aria-label")!=="Search conversations")return;window.__olunePrebootSearch=t.value},true)}catch(e){}})();`;
