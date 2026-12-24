let ctx = null;
let root = null;

function render({focus = false} = {}) {
  if (!root || !root.isConnected) return;
  root.innerHTML = '<header class="top"><div><button class="te-link" type="button" data-act="ca-more">More</button></div><h1 class="title" id="s1-h" tabindex="-1">Plans and care</h1></header>';
  if (focus) root.querySelector('#s1-h').focus({preventScroll: true});
}

function onClick(e) {
  if (e.target.closest('[data-act="ca-more"]')) ctx.go('more');
}

// ---------- the shell's side ----------
// options.view is 'care' for the list and 'form' for a plan or routine; options.arg is what the caller gave `go`.
export function mount(el, shellCtx, {focus = false} = {}) {
  ctx = shellCtx;
  if (root !== el) {
    root = el;
    el.addEventListener('click', onClick);
  }
  render({focus});
}

export function reset() {}

export function forget() {}
