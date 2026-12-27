import { OURS } from "./copy.ts";

/** Our own comment box. The site's needs to hear every key press, which is what we can't allow. */
export const BOX = "ol-comment-box";

export function drawBox(postId: string): HTMLElement {
  const box = document.createElement(BOX);
  box.setAttribute(OURS, "box");
  box.setAttribute("post-id", postId);
  const styles = new CSSStyleSheet();
  // The site's own colors, so it follows light and dark, with plain ones in case they're renamed.
  styles.replaceSync(`
    :host { display: block; margin: 16px 0; }
    form { display: flex; flex-direction: column; border: 1px solid var(--color-neutral-border, #8888); border-radius: 20px; padding: 8px 16px; }
    form:focus-within { border-color: var(--color-neutral-border-strong, currentColor); }
    textarea { font: inherit; color: inherit; background: none; border: 0; outline: 0; resize: none; min-height: 24px; field-sizing: content; }
    div { display: flex; justify-content: flex-end; gap: 8px; }
    /* One line until it's used, like the site's own. */
    form:not(:focus-within, :has(textarea:not(:placeholder-shown))) div { display: none; }
    button { font: inherit; font-size: 12px; font-weight: 600; border: 0; border-radius: 999px; padding: 6px 12px; cursor: pointer; }
    button[type=reset] { color: inherit; background: var(--color-secondary-background, #8883); }
    button[type=submit] { color: #fff; background: var(--color-brand-background, #0a449b); }`);
  const words = document.createElement("textarea");
  words.placeholder = "Join the conversation";
  words.ariaLabel = "Write a comment";
  words.rows = 1;
  const buttons = document.createElement("div");
  buttons.append(button("reset", "Cancel"), button("submit", "Comment"));
  const form = document.createElement("form");
  form.append(words, buttons);
  const root = box.attachShadow({ mode: "open" });
  root.adoptedStyleSheets = [styles];
  root.append(form);
  return box;
}

function button(type: "reset" | "submit", words: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = type;
  button.textContent = words;
  return button;
}
