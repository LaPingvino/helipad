// Static pages (device test, courses): if 6-dot display mode is on
// in preferences, hide the 8-dot-only sections/links marked
// data-eight-dot. Default off: nothing hidden.
try {
  const prefs = JSON.parse(localStorage.getItem('helipad.preferences') || '{}');
  if (prefs.sixDotDisplay) {
    for (const el of document.querySelectorAll('[data-eight-dot]'))
      el.hidden = true;
    const note = document.createElement('p');
    note.textContent = '6-dot display mode is on, so 8-dot-only ' +
      'options are hidden here. Turn it off in the converter ' +
      'settings to see them again.';
    document.querySelector('main')?.prepend(note);
  }
} catch { /* no preferences: show everything */ }
