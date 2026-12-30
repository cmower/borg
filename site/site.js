const tour = document.querySelector('.tour');
if (tour) {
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
}
