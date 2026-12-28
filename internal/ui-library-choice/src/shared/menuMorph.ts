import { Spring } from "./spring";

export function morphMenuFromButton(menu: HTMLElement, button: HTMLElement) {
  const phone = document.getElementById("phone");
  if (!phone) return;
  let node: HTMLElement | null = menu.parentElement;
  while (node && node.id !== "portal" && node.id !== "phone") {
    node.style.transform = "none";
    node.style.inset = "0";
    node.style.top = "0";
    node.style.left = "0";
    node.style.right = "0";
    node.style.bottom = "0";
    node.style.position = "absolute";
    node.style.width = "100%";
    node.style.height = "100%";
    node = node.parentElement;
  }
  const a = button.getBoundingClientRect();
  const p = phone.getBoundingClientRect();
  const ax = a.left - p.left;
  const ay = a.top - p.top;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const apply = (v: number) => {
    const w = 44 + (258 - 44) * v;
    const h = 44 + (168 - 44) * v;
    menu.style.position = "absolute";
    menu.style.left = `${ax + 44 - w}px`;
    menu.style.top = `${ay}px`;
    menu.style.width = `${w}px`;
    menu.style.height = `${h}px`;
    menu.style.borderRadius = `${22 + 8 * v}px`;
    menu.style.setProperty("--r", `${22 + 8 * v}px`);
    menu.style.opacity = String(Math.min(1, 0.2 + v));
  };
  if (reduced) {
    apply(1);
    return;
  }
  const sp = new Spring(0, apply, { response: 0.34, damping: 0.8 });
  apply(0);
  sp.to(1);
}
