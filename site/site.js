import {shouldOpenWorkspace} from './arrival.mjs';

// This small script runs in the head, before the introduction can flash.
// Leave the static page usable if storage stalls or navigation is blocked.
if (location.pathname==='/' || location.pathname==='/index.html') {
  const root=document.documentElement;
  root.hidden=!location.hash;
  const showHome=()=>{root.hidden=false;};
  const timeout=setTimeout(showHome,2000);
  shouldOpenWorkspace(window).then(open=>{
    if (open && root.hidden && !location.hash) {
      location.replace('/open/');
    } else {
      clearTimeout(timeout);
      showHome();
    }
  });
}

document.addEventListener('DOMContentLoaded',()=>{
  const tour = document.querySelector('.tour');
  if (!tour) return;
  function bind(control, panel) {
    const buttons = tour.querySelectorAll('['+control+']');
    const panels = tour.querySelectorAll('['+panel+']');
    for (const button of buttons) button.addEventListener('click', () => {
      for (const item of buttons) item.setAttribute('aria-pressed', item === button);
      for (const section of panels) section.hidden = section.getAttribute(panel) !== button.getAttribute(control);
    });
  }
  bind('data-view', 'data-pane');
  bind('data-pick', 'data-note');
});
