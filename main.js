/**
 * Page behavior: theme toggle, nav border on scroll, reveal-on-scroll and
 * highlighting the current section in the nav.
 *
 * The initial theme is set by a small inline script in <head>, so the page
 * never flashes the wrong colors before this file loads.
 */
(() => {
  const THEME_STORAGE_KEY = 'theme';
  const root = document.documentElement;

  const initThemeToggle = () => {
    const toggle = document.querySelector('.theme-toggle');
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');

    /** Keeps the browser UI color in sync with the page background. */
    const syncThemeColor = () => {
      themeColorMeta.content = getComputedStyle(root).getPropertyValue('--bg').trim();
    };

    toggle.addEventListener('click', () => {
      const nextTheme = root.dataset.theme === 'light' ? 'dark' : 'light';
      root.dataset.theme = nextTheme;
      syncThemeColor();

      try {
        localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
      } catch {
        // Storage can be blocked (e.g. private mode); the choice then lasts for this visit only.
      }
    });

    syncThemeColor();
  };

  const initNavBorder = () => {
    const nav = document.querySelector('.nav');
    const update = () => nav.classList.toggle('is-scrolled', window.scrollY > 8);

    window.addEventListener('scroll', update, { passive: true });
    update();
  };

  const initReveal = () => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries
          .filter((entry) => entry.isIntersecting)
          .forEach(({ target }) => {
            target.classList.add('is-in');
            observer.unobserve(target);
          });
      },
      { rootMargin: '0px 0px -8% 0px' },
    );

    document.querySelectorAll('.reveal').forEach((element) => observer.observe(element));
  };

  const initScrollSpy = () => {
    const links = [...document.querySelectorAll('.nav__links a')];
    const linkBySectionId = new Map(links.map((link) => [link.hash.slice(1), link]));

    const setCurrent = (sectionId) => {
      links.forEach((link) => link.removeAttribute('aria-current'));
      // The hero has no nav link, so nothing is highlighted while it is in view.
      linkBySectionId.get(sectionId)?.setAttribute('aria-current', 'true');
    };

    // A section counts as current while it crosses a thin band just above the middle of the viewport.
    const observer = new IntersectionObserver(
      (entries) => {
        const current = entries.find((entry) => entry.isIntersecting);
        if (current) setCurrent(current.target.id);
      },
      { rootMargin: '-45% 0px -50% 0px' },
    );

    document.querySelectorAll('main section[id]').forEach((section) => observer.observe(section));
  };

  initThemeToggle();
  initNavBorder();
  initReveal();
  initScrollSpy();
})();
