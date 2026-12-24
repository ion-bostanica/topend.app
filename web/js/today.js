let root = null;

function render({focus = false} = {}) {
  if (!root || !root.isConnected) return;
  root.innerHTML = '<header class="top"><h1 class="title" id="s1-h" tabindex="-1">Today</h1></header>';
  if (focus) root.querySelector('#s1-h').focus({preventScroll: true});
}

// ---------- the shell's side ----------
export function mount(el, shellCtx, {focus = false} = {}) {
  root = el;
  render({focus});
}

export function reset() {}

export function forget() {}
