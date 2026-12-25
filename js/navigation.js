/* ==========================================================================
   navigation.js — Navbar scroll state, active link highlighting, mobile drawer
   ========================================================================== */

(function () {
  'use strict';

  function initNavbar() {
    const navbar = document.querySelector('.navbar');
    const toggle = document.querySelector('.navbar__toggle');
    const mobileMenu = document.querySelector('.mobile-menu');

    if (!navbar) return;

    const isOverlayHero = navbar.dataset.overlay === 'true';

    // Solid dark header on scroll when overlaid on hero
    const updateScrollState = () => {
      if (!isOverlayHero) {
        navbar.classList.add('is-scrolled');
        return;
      }
      if (window.scrollY > 40) {
        navbar.classList.add('is-scrolled');
      } else {
        navbar.classList.remove('is-scrolled');
      }
    };

    updateScrollState();
    window.addEventListener('scroll', updateScrollState, { passive: true });

    // Mobile drawer toggle
    if (toggle && mobileMenu) {
      const setOpen = (open) => {
        mobileMenu.classList.toggle('is-open', open);
        toggle.setAttribute('aria-expanded', String(open));
        document.body.style.overflow = open ? 'hidden' : '';
      };

      toggle.addEventListener('click', () => {
        const isOpen = mobileMenu.classList.contains('is-open');
        setOpen(!isOpen);
      });

      mobileMenu.querySelectorAll('a').forEach((link) => {
        link.addEventListener('click', () => setOpen(false));
      });

      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && mobileMenu.classList.contains('is-open')) {
          setOpen(false);
          toggle.focus();
        }
      });

      window.addEventListener('resize', () => {
        if (window.innerWidth > 960 && mobileMenu.classList.contains('is-open')) {
          setOpen(false);
        }
      });
    }

    // Active navigation link detection from pathname
    const currentFile = window.location.pathname.split('/').pop() || 'index.html';
    document.querySelectorAll('.navbar__link, .mobile-menu__link').forEach((link) => {
      const href = link.getAttribute('href');
      if (!href) return;
      const linkFile = href.split('#')[0] || 'index.html';
      if (linkFile === currentFile) {
        link.classList.add('is-active');
        link.setAttribute('aria-current', 'page');
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initNavbar);
  } else {
    initNavbar();
  }
})();
