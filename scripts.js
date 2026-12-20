// Navigation and research content are static HTML; these are optional enhancements.
const year = document.getElementById('year');
if (year) year.textContent = new Date().getFullYear();

// One shared search/category/topic state drives the journal and its research graph.
const blogFilter = document.getElementById('blog-filter');
const blogCategory = document.getElementById('blog-category');
const blogSearch = document.getElementById('graph-search');
const blogGroup = document.getElementById('graph-group');
const blogEntries = [...document.querySelectorAll('#blog-posts .blog-entry')];
if (blogFilter && blogCategory && blogEntries.length) {
  const explorer = document.getElementById('graph-explorer');
  const more = document.getElementById('blog-more');
  let limit = 12;
  const filterPosts = (reset = true) => {
    if (reset) limit = 12;
    const category = blogCategory.value;
    const research = !category || category === 'Research note';
    if (!research) blogGroup.value = '';
    blogGroup.disabled = !research;
    if (explorer) explorer.hidden = !research;
    const query = blogSearch.value.trim().toLowerCase();
    const matching = blogEntries.filter(entry => (!category || entry.dataset.category === category)
      && (!query || entry.dataset.search.toLowerCase().includes(query))
      && (!blogGroup.value || entry.dataset.groups.split(' ').includes(blogGroup.value)));
    const shown = new Set(matching.slice(0,limit));
    blogEntries.forEach(entry => { entry.hidden = !shown.has(entry); });
    document.getElementById('blog-filter-empty').hidden = matching.length !== 0;
    document.getElementById('blog-filter-status').textContent = `${matching.length} matching posts · ${Math.min(limit,matching.length)} shown`;
    document.getElementById('results-heading').textContent = category ? blogCategory.selectedOptions[0].textContent.replace(/ \(\d+\)$/, '') : 'All posts';
    more.hidden = matching.length <= limit;
    more.textContent = `Show more (${Math.max(0,matching.length-limit)} remaining)`;
    document.dispatchEvent(new CustomEvent('journal:filter'));
  };
  blogCategory.addEventListener('change', () => filterPosts());
  blogSearch.addEventListener('input', () => filterPosts());
  blogGroup.addEventListener('change', () => filterPosts());
  more.addEventListener('click', () => { limit += 12; filterPosts(false); });
  window.addEventListener('pageshow', () => filterPosts());
  filterPosts(); blogFilter.hidden = false;
}

// Preserve bookmarks to sections on the former single-page website.
if (document.body.dataset.page === 'home') {
  const legacy = { '#news': 'news.html', '#about': 'news.html', '#background': 'news.html', '#research': 'research.html', '#outputs': 'publications.html', '#contact': 'contact.html' };
  const followLegacyLink = () => {
    const destination = legacy[window.location.hash];
    if (destination) window.location.replace(destination);
  };
  followLegacyLink();
  window.addEventListener('hashchange', followLegacyLink);
}

const menu = document.querySelector('.menu-toggle');
const nav = document.getElementById('primary-nav');
if (menu && nav) {
  document.documentElement.classList.add('nav-enhanced');
  menu.hidden = false;
  const closeMenu = () => {
    menu.setAttribute('aria-expanded', 'false');
    nav.classList.remove('is-open');
  };
  menu.addEventListener('click', () => {
    const isOpen = menu.getAttribute('aria-expanded') === 'true';
    menu.setAttribute('aria-expanded', String(!isOpen));
    nav.classList.toggle('is-open', !isOpen);
  });
  nav.addEventListener('click', (event) => {
    if (event.target.closest('a')) closeMenu();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
      closeMenu();
      menu.focus();
    }
  });
  window.matchMedia('(min-width: 761px)').addEventListener('change', closeMenu);
}

// Fit the entire journal figure before zooming, even for large, fixed-size SVGs.
const figureDialog = document.querySelector('.figure-dialog');
if (figureDialog?.showModal) {
  const canvas = figureDialog.querySelector('.figure-canvas');
  const zoom = figureDialog.querySelector('.figure-zoom');
  const original = figureDialog.querySelector('.figure-original');
  const setZoom = (enlarged) => {
    canvas.classList.toggle('enlarged', enlarged);
    zoom.textContent = enlarged ? 'Fit to screen' : 'Zoom in';
    canvas.scrollTo(0, 0);
  };
  for (const link of document.querySelectorAll('.publication-figure')) {
    link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('click', (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
      const image = new Image();
      image.alt = link.querySelector('img').alt;
      image.src = original.href = link.href;
      canvas.replaceChildren(image);
      setZoom(false);
      figureDialog.showModal();
    });
  }
  zoom.addEventListener('click', () => setZoom(!canvas.classList.contains('enlarged')));
  figureDialog.addEventListener('click', (event) => {
    if (event.target === figureDialog) figureDialog.close();
  });
}

// Keep both figures accessible as ordinary links when scripting is unavailable.
for (const pair of document.querySelectorAll('.field-pair')) {
  const controls = pair.querySelector('.field-switch');
  const buttons = [...controls.querySelectorAll('button')];
  const fields = pair.querySelectorAll('.field-view');
  function showField(index) {
    buttons.forEach((button, i) => {
      button.setAttribute('aria-pressed', String(index === i));
      fields[i].hidden = index !== i;
    });
  }
  buttons.forEach((button, i) => button.addEventListener('click', () => showField(i)));
  showField(buttons.findIndex(button => button.getAttribute('aria-pressed') === 'true'));
  controls.hidden = false;
}
