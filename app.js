(() => {
  const header = document.getElementById('siteHeader');
  const onScroll = () => {
    if (header) header.classList.toggle('scrolled', window.scrollY > 24);
  };
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  // Mobile nav
  const navToggle = document.getElementById('navToggle');
  const navLinks = document.getElementById('navLinks');
  const closeNav = () => {
    navToggle?.classList.remove('open');
    navLinks?.classList.remove('open');
    navToggle?.setAttribute('aria-expanded', 'false');
  };
  navToggle?.addEventListener('click', () => {
    const open = !navLinks?.classList.contains('open');
    navLinks?.classList.toggle('open', open);
    navToggle.classList.toggle('open', open);
    navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  navLinks?.querySelectorAll('a').forEach(link => link.addEventListener('click', closeNav));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeNav();
  });

  // Scene tabs
  const sceneTabs = Array.from(document.querySelectorAll('.scene-tab'));
  const scenePanels = Array.from(document.querySelectorAll('.scene-panel'));
  sceneTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const scene = tab.dataset.scene;
      sceneTabs.forEach(t => {
        const active = t === tab;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      scenePanels.forEach(panel => panel.classList.toggle('active', panel.dataset.panel === scene));
    });
  });

  // Deploy tabs
  const deployTabs = Array.from(document.querySelectorAll('.deploy-tab'));
  const deployPanels = Array.from(document.querySelectorAll('.deploy-panel'));
  deployTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const key = tab.dataset.deploy;
      deployTabs.forEach(t => {
        const active = t === tab;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      deployPanels.forEach(panel => panel.classList.toggle('active', panel.dataset.deployPanel === key));
    });
  });

  // Copy buttons
  document.querySelectorAll('.copy-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const target = document.getElementById(btn.dataset.copy || '');
      const label = btn.querySelector('span');
      if (!target) return;
      const text = target.innerText.replace(/^\$\s?/gm, '');
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
        } else {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          ta.remove();
        }
        if (label) {
          const old = label.textContent;
          label.textContent = '已复制';
          setTimeout(() => { label.textContent = old || '复制'; }, 1600);
        }
      } catch (_) {
        if (label) label.textContent = '复制失败';
      }
    });
  });

  // Reveal on scroll
  const revealEls = Array.from(document.querySelectorAll('.reveal'));
  if ('IntersectionObserver' in window && revealEls.length) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -30px 0px' });
    revealEls.forEach(el => io.observe(el));
  } else {
    revealEls.forEach(el => el.classList.add('in'));
  }

  // FAQ: close other items when opening one
  document.querySelectorAll('.faq-list details').forEach(item => {
    item.addEventListener('toggle', () => {
      if (!item.open) return;
      document.querySelectorAll('.faq-list details').forEach(other => {
        if (other !== item) other.open = false;
      });
    });
  });
})();
