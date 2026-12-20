const contentsMenu = document.querySelector('.note-tools details');
if (contentsMenu) {
  document.addEventListener('click', event => {
    if (contentsMenu.open && (!contentsMenu.contains(event.target) || event.target.closest('a'))) {
      contentsMenu.open = false;
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && contentsMenu.open) {
      contentsMenu.open = false;
      contentsMenu.querySelector('summary').focus();
    }
  });
}
