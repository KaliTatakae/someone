(() => {
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Keep the ambient hearts sparse and quiet so they decorate rather than distract.
  const heartField = document.querySelector('.floating-hearts');
  if (heartField && !prefersReducedMotion) {
    const addHeart = () => {
      const heart = document.createElement('span');
      heart.className = 'floating-heart';
      heart.textContent = Math.random() > 0.35 ? '♥' : '♡';
      heart.style.left = `${Math.random() * 100}%`;
      heart.style.setProperty('--drift', `${Math.round(Math.random() * 90 - 45)}px`);
      heart.style.animationDuration = `${Math.round(11 + Math.random() * 8)}s`;
      heart.style.fontSize = `${11 + Math.round(Math.random() * 8)}px`;
      heartField.appendChild(heart);
      window.setTimeout(() => heart.remove(), 20000);
    };
    window.setTimeout(addHeart, 900);
    window.setInterval(addHeart, 3200);
  }

  // Keep the audio node outside the page content, so it never resets between pages.
  const music = document.getElementById('background-music');
  const musicToggle = document.querySelector('.music-toggle');
  const journalTrack = music?.dataset.journalSrc || music?.src;
  const favouriteTrack = music?.dataset.favouriteSrc;
  const musicStateKey = 'ourLittleWorld.musicState';
  let musicState = null;
  try { musicState = JSON.parse(sessionStorage.getItem(musicStateKey) || 'null'); } catch (_error) { /* Session storage may be unavailable. */ }
  let shouldKeepMusicPlaying = Boolean(musicState?.playing);

  const saveMusicState = () => {
    if (!music || !shouldKeepMusicPlaying) return;
    const positions = musicState?.positions && typeof musicState.positions === 'object' ? musicState.positions : {};
    if (music.src && Number.isFinite(music.currentTime)) positions[music.src] = music.currentTime;
    musicState = { playing: true, track: music.src, time: music.currentTime || 0, positions };
    try {
      sessionStorage.setItem(musicStateKey, JSON.stringify(musicState));
    } catch (_error) { /* Session storage may be unavailable. */ }
  };

  const tryResumeMusic = () => {
    if (!music || !shouldKeepMusicPlaying || !music.paused) return;
    music.play().then(saveMusicState).catch(() => {
      if (musicToggle) musicToggle.querySelector('.music-label').textContent = 'Tap to resume our song';
    });
  };

  if (music && musicToggle) {
    const setMusicState = (playing) => {
      musicToggle.setAttribute('aria-pressed', String(playing));
      musicToggle.setAttribute('aria-label', playing ? 'Pause background music' : 'Play background music');
      musicToggle.querySelector('.music-label').textContent = playing ? 'Pause our song' : 'Play our song';
    };

    music.addEventListener('play', () => {
      shouldKeepMusicPlaying = true;
      setMusicState(true);
      saveMusicState();
    });
    music.addEventListener('timeupdate', saveMusicState);
    music.addEventListener('error', () => {
      musicToggle.querySelector('.music-label').textContent = 'Song could not load';
    });

    musicToggle.addEventListener('click', async () => {
      if (music.paused) {
        shouldKeepMusicPlaying = true;
        try {
          await music.play();
        } catch (_error) {
          shouldKeepMusicPlaying = false;
          musicToggle.setAttribute('aria-label', 'Try playing background music again');
          musicToggle.querySelector('.music-label').textContent = 'Tap to try again';
        }
      } else {
        shouldKeepMusicPlaying = false;
        try { sessionStorage.removeItem(musicStateKey); } catch (_error) { /* Session storage may be unavailable. */ }
        music.pause();
        setMusicState(false);
      }
    });
  }

  const syncTrackToPage = (pathname) => {
    if (!music) return;
    const isFavouritePage = /^\/month\/favourite(?:\/|$)/i.test(pathname) || pathname === '/love-note';
    const targetTrack = isFavouritePage && favouriteTrack ? favouriteTrack : journalTrack;
    if (!targetTrack) return;
    const targetUrl = new URL(targetTrack, window.location.href).href;
    if (targetUrl === music.src) {
      tryResumeMusic();
      return;
    }
    saveMusicState();
    const wasPlaying = shouldKeepMusicPlaying;
    const resumeAt = Number(musicState?.positions?.[targetUrl]) || 0;
    music.src = targetTrack;
    music.load();
    const resumeNewTrack = () => {
      if (music.src !== targetUrl) return;
      if (resumeAt > 0 && Number.isFinite(music.duration)) music.currentTime = Math.min(resumeAt, Math.max(0, music.duration - 1));
      if (wasPlaying) tryResumeMusic();
    };
    if (music.readyState >= 1) resumeNewTrack();
    else music.addEventListener('loadedmetadata', resumeNewTrack, { once: true });
  };

  const activatePage = (documentTitle, bodyClass, incomingContent, incomingHomeLink) => {
    const currentContent = document.querySelector('.page-content');
    if (currentContent && incomingContent) currentContent.replaceWith(incomingContent);
    document.title = documentTitle;
    document.body.className = bodyClass;

    const headerActions = document.querySelector('.header-actions');
    const currentHomeLink = headerActions?.querySelector('.text-link');
    if (incomingHomeLink && headerActions && !currentHomeLink) {
      headerActions.insertBefore(incomingHomeLink, headerActions.firstChild);
    } else if (!incomingHomeLink && currentHomeLink) {
      currentHomeLink.remove();
    }

    syncTrackToPage(window.location.pathname);
    initializePageFeatures();
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'instant' : 'smooth' });
  };

  const loadPage = async (destination, addHistory = true) => {
    const pageWipe = document.querySelector('.page-wipe');
    pageWipe?.classList.add('is-active');
    try {
      const response = await fetch(destination.href, { headers: { 'X-Requested-With': 'fetch' } });
      if (!response.ok) throw new Error(`Page request failed: ${response.status}`);
      const html = await response.text();
      const nextDocument = new DOMParser().parseFromString(html, 'text/html');
      const nextContent = nextDocument.querySelector('.page-content');
      if (!nextContent) throw new Error('The requested page did not contain page content.');

      if (addHistory) window.history.pushState({}, '', destination.href);
      activatePage(
        nextDocument.title,
        nextDocument.body.className,
        nextContent,
        nextDocument.querySelector('.header-actions .text-link'),
      );
      window.setTimeout(() => pageWipe?.classList.remove('is-active'), prefersReducedMotion ? 10 : 220);
    } catch (_error) {
      window.location.assign(destination.href);
    }
  };

  // Internal transitions preserve the audio element and browser history.
  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.target || link.hasAttribute('download')) return;
    const destination = new URL(link.href, window.location.href);
    if (destination.origin !== window.location.origin || destination.pathname === window.location.pathname) return;

    if (link.hasAttribute('data-start-music') && music?.paused) {
      // Start during this trusted click so browser media-gesture rules allow playback.
      shouldKeepMusicPlaying = true;
      music.play().catch(() => {
        shouldKeepMusicPlaying = false;
        if (musicToggle) musicToggle.querySelector('.music-label').textContent = 'Tap to play our song';
      });
    }

    event.preventDefault();
    loadPage(destination);
  });

  window.addEventListener('popstate', () => {
    loadPage(new URL(window.location.href), false);
  });
  window.addEventListener('pagehide', saveMusicState);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') tryResumeMusic();
    else saveMusicState();
  });

  // Accessible, keyboard-friendly image lightbox.
  const initializePageFeatures = () => {
  const laterButton = document.querySelector('[data-later]');
  if (laterButton && !laterButton.dataset.bound) {
    laterButton.dataset.bound = 'true';
    laterButton.addEventListener('click', () => {
      const card = laterButton.closest('.welcome-card');
      card.classList.toggle('is-later');
      laterButton.setAttribute('aria-expanded', String(card.classList.contains('is-later')));
    });
  }

  const lightbox = document.getElementById('lightbox');
  const cards = [...document.querySelectorAll('button.memory-card[data-image]')];
  if (!lightbox || !cards.length || lightbox.dataset.bound) return;
  lightbox.dataset.bound = 'true';

  const image = lightbox.querySelector('.lightbox-image');
  const note = lightbox.querySelector('.lightbox-note');
  const counter = lightbox.querySelector('.lightbox-counter');
  const heart = lightbox.querySelector('.lightbox-heart');
  const closeButton = lightbox.querySelector('.lightbox-close');
  let currentIndex = 0;
  let previouslyFocused = null;

  const showImage = (index) => {
    currentIndex = (index + cards.length) % cards.length;
    const card = cards[currentIndex];
    image.src = card.dataset.image;
    image.alt = card.querySelector('img')?.alt || 'A favourite memory';
    note.textContent = card.dataset.note || 'A little moment, a forever memory. ❤️';
    counter.textContent = `${String(currentIndex + 1).padStart(2, '0')}  /  ${String(cards.length).padStart(2, '0')}`;
    heart.classList.remove('pop');
    void heart.offsetWidth;
    heart.classList.add('pop');
  };

  const openLightbox = (index) => {
    previouslyFocused = document.activeElement;
    showImage(index);
    lightbox.classList.add('is-open');
    lightbox.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    closeButton.focus();
  };

  const closeLightbox = () => {
    lightbox.classList.remove('is-open');
    lightbox.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-open');
    window.setTimeout(() => { image.removeAttribute('src'); }, 250);
    if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
  };

  cards.forEach((card, index) => card.addEventListener('click', () => openLightbox(index)));
  closeButton.addEventListener('click', closeLightbox);
  lightbox.querySelector('.lightbox-prev').addEventListener('click', () => showImage(currentIndex - 1));
  lightbox.querySelector('.lightbox-next').addEventListener('click', () => showImage(currentIndex + 1));
  lightbox.addEventListener('click', (event) => {
    if (event.target === lightbox) closeLightbox();
  });
  document.addEventListener('keydown', (event) => {
    if (!lightbox.classList.contains('is-open')) return;
    if (event.key === 'Escape') closeLightbox();
    if (event.key === 'ArrowLeft') showImage(currentIndex - 1);
    if (event.key === 'ArrowRight') showImage(currentIndex + 1);
  });
  };

  initializePageFeatures();
  syncTrackToPage(window.location.pathname);
})();
