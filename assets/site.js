// Previews live in their own column, outside the text and link hit areas.
const preview = document.querySelector('.project-preview');
const clearProjectPreview = () => {
  if (!preview) return;
  preview.replaceChildren();
  preview.classList.remove('image-load-frame', 'is-image-loading', 'is-image-error');
  preview.style.removeProperty('--image-position');
  delete preview.dataset.project;
};
document.querySelectorAll('.project-row').forEach((row) => {
  const link = row.querySelector('.project-link');
  const show = () => {
    if (!preview) return;
    if (preview.dataset.project === row.dataset.project &&
        !preview.classList.contains('is-image-error')) return;
    const original = row.querySelector('.mobile-project-image img.progressive-image') ||
      row.querySelector('.mobile-project-image img:not(.image-placeholder-preview)');
    if (!original) return;
    const image = original.cloneNode(false);
    image.alt = '';
    image.loading = 'eager';
    image.sizes = '30vw';
    image.removeAttribute('id');
    image.classList.remove('is-loaded');
    clearProjectPreview();
    document.querySelectorAll('.is-previewing').forEach(item => item.classList.remove('is-previewing'));
    preview.replaceChildren(image);
    preview.dataset.project = row.dataset.project;
    row.classList.add('is-previewing');
    // Dynamically inserted hover images need their own load/error listeners.
    initializeImage(image);
  };
  const hide = () => {
    if (preview?.dataset.project === row.dataset.project) clearProjectPreview();
    row.classList.remove('is-previewing');
  };
  link.addEventListener('pointerenter', show);
  link.addEventListener('pointerleave', () => {
    if (document.activeElement !== link) hide();
  });
  link.addEventListener('focus', show);
  link.addEventListener('blur', hide);
});
window.addEventListener('pageshow', () => {
  clearProjectPreview();
  document.querySelectorAll('.is-previewing').forEach(row => row.classList.remove('is-previewing'));
});

// Keep image boxes informative while Cloudinary selects and downloads the
// appropriate responsive source. The tiny blurred image is deliberately a
// background, so it never competes with the final image in layout.
document.documentElement.classList.add('has-progressive-images');

const imageFrame = image => image.closest(
  '.archive-image, .artwork-main-image, .artwork-additional-image, .artwork-image, .mobile-project-image, .event-preview, .project-preview'
) || image.parentElement;

const beginImageLoad = (image, placeholderOverride) => {
  const frame = imageFrame(image);
  if (!frame) return;
  const placeholder = placeholderOverride || image.dataset.placeholder;
  frame.classList.add('image-load-frame', 'is-image-loading');
  frame.classList.remove('is-image-error');
  frame.style.setProperty('--image-position', getComputedStyle(image).objectPosition || '50% 50%');
  frame.querySelector('.image-placeholder-preview')?.remove();
  if (placeholder) {
    const preview = image.cloneNode(false);
    preview.removeAttribute('src');
    preview.removeAttribute('srcset');
    preview.removeAttribute('sizes');
    preview.removeAttribute('loading');
    preview.removeAttribute('fetchpriority');
    preview.removeAttribute('id');
    preview.className = 'image-placeholder-preview';
    preview.alt = '';
    preview.setAttribute('aria-hidden', 'true');
    preview.src = placeholder;
    frame.insertBefore(preview, image);
  }
  image.classList.remove('is-loaded');
};

const finishImageLoad = image => {
  const frame = imageFrame(image);
  image.classList.add('is-loaded');
  frame?.classList.remove('is-image-loading', 'is-image-error');
  frame?.querySelector('.image-placeholder-preview')?.remove();
  frame?.style.removeProperty('--image-position');
};

const failImageLoad = image => {
  const frame = imageFrame(image);
  frame?.classList.remove('is-image-loading');
  frame?.classList.add('is-image-error');
};

// Only initialize real images. A placeholder is never a gallery source.
const initializeImage = image => {
  if (image.complete && image.naturalWidth > 0) {
    finishImageLoad(image);
    return;
  }
  const settle = success => {
    image.removeEventListener('load', onLoad);
    image.removeEventListener('error', onError);
    // A previous gallery view may finish after it has been replaced.
    if (!image.isConnected) return;
    if (success) finishImageLoad(image);
    else failImageLoad(image);
  };
  const onLoad = () => settle(true);
  const onError = () => settle(false);
  image.addEventListener('load', onLoad);
  image.addEventListener('error', onError);
  beginImageLoad(image);
  if (image.complete && image.naturalWidth > 0) onLoad();
  else if (image.complete && image.currentSrc) onError();
};

// Build galleries before inserting any progressive placeholders. Keep an
// independent, unmodified original image for every selectable view.
document.querySelectorAll('.work-images.multiple').forEach((gallery) => {
  const links = [...gallery.querySelectorAll(':scope > .artwork-image')];
  if (links.length < 2) return;

  const originalImage = link => link.querySelector('img.progressive-image') ||
    link.querySelector('img:not(.image-placeholder-preview)');
  const views = links.map(link => {
    const image = originalImage(link);
    return image && {
      template: image.cloneNode(false),
      href: link.href,
      label: link.getAttribute('aria-label') || image.alt
    };
  });
  if (views.some(view => !view)) return;

  const mainLink = links[0];
  gallery.classList.add('is-gallery');
  mainLink.classList.add('gallery-main');

  const thumbnails = document.createElement('div');
  thumbnails.className = 'gallery-thumbnails';
  thumbnails.setAttribute('aria-label', 'Artwork views');

  views.forEach((view, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'gallery-thumbnail';
    button.setAttribute('aria-label', `Show artwork view ${index + 1}`);
    button.setAttribute('aria-pressed', index === 0 ? 'true' : 'false');

    const thumbnailImage = view.template.cloneNode(false);
    thumbnailImage.alt = '';
    thumbnailImage.loading = 'lazy';
    thumbnailImage.sizes = '(max-width: 760px) 76px, 10vw';
    thumbnailImage.removeAttribute('fetchpriority');
    thumbnailImage.removeAttribute('data-placeholder');
    thumbnailImage.removeAttribute('id');
    thumbnailImage.classList.remove('progressive-image', 'is-loaded');
    // Thumbnails do not need the full-size artwork's responsive variants.
    const thumbnailSource = view.template.getAttribute('src');
    if (thumbnailSource && /^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/c_limit,w_\d+\//.test(thumbnailSource)) {
      const resize = width => thumbnailSource.replace(/\/c_limit,w_\d+\//, `/c_limit,w_${width}/`);
      thumbnailImage.srcset = `${resize(120)} 120w, ${resize(240)} 240w`;
      thumbnailImage.src = resize(240);
    }
    button.append(thumbnailImage);

    // Preload on intent, but do not use its asynchronous callbacks to
    // change the currently selected view.
    let preparedImage;
    const prepare = () => {
      if (preparedImage) return;
      preparedImage = view.template.cloneNode(false);
      preparedImage.loading = 'eager';
    };
    button.addEventListener('pointerenter', prepare, { once: true });
    button.addEventListener('focus', prepare, { once: true });
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-pressed') === 'true' &&
          !mainLink.classList.contains('is-image-error')) return;

      // A fresh element per selection isolates in-flight load/error events.
      // Even if an older request finishes last, it cannot change this view.
      const nextImage = view.template.cloneNode(false);
      nextImage.loading = 'eager';
      mainLink.replaceChildren(nextImage);
      mainLink.href = view.href;
      mainLink.setAttribute('aria-label', view.label);
      thumbnails.querySelectorAll('.gallery-thumbnail').forEach(item =>
        item.setAttribute('aria-pressed', item === button ? 'true' : 'false')
      );
      initializeImage(nextImage);
    });

    thumbnails.append(button);
  });

  links.slice(1).forEach(link => link.remove());
  gallery.append(thumbnails);
});

// Thumbnails use real responsive sources directly, without blurred overlays.
document.querySelectorAll('img:not(.image-placeholder-preview)').forEach(image => {
  if (!image.closest('.gallery-thumbnail')) initializeImage(image);
});

const artworkFilters = document.querySelector('.artwork-filters');
if (artworkFilters) {
  const menus = [...artworkFilters.querySelectorAll('.filter-menu')];
  const options = [...artworkFilters.querySelectorAll('.filter-option')];
  const cards = [...document.querySelectorAll('[data-artwork-card]')];
  const availability = artworkFilters.querySelector('[data-availability-filter]');
  const activeList = artworkFilters.querySelector('.active-filter-list');
  const resultCount = artworkFilters.querySelector('[data-artwork-count]');
  const clearButton = artworkFilters.querySelector('.clear-filters');
  const selected = new Map(menus.map(menu => [menu.dataset.filterGroup, new Set()]));

  const optionFor = (group, value) => options.find(option =>
    option.closest('.filter-menu').dataset.filterGroup === group && option.dataset.filterValue === value
  );

  const loadState = () => {
    const params = new URLSearchParams(window.location.search);
    selected.forEach((values, group) => {
      (params.get(group) || '').split(',').filter(Boolean).forEach(value => {
        if (optionFor(group, value)) values.add(value);
      });
    });
    availability.checked = params.get('availability') === 'available';
  };

  const cardMatches = card => {
    // Compatibility for older untagged static cards.
    if (!card.dataset.filterReady) return true;
    for (const [group, values] of selected) {
      if (!values.size) continue;
      const cardValues = new Set((card.dataset[`filter${group[0].toUpperCase()}${group.slice(1)}`] || '').split('|').filter(Boolean));
      if (![...values].some(value => cardValues.has(value))) return false;
    }
    return !availability.checked || (card.dataset.availability || 'available') === 'available';
  };

  const updateUrl = () => {
    const params = new URLSearchParams();
    selected.forEach((values, group) => {
      if (values.size) params.set(group, [...values].join(','));
    });
    if (availability.checked) params.set('availability', 'available');
    const query = params.toString();
    history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
  };

  const render = () => {
    options.forEach(option => {
      const group = option.closest('.filter-menu').dataset.filterGroup;
      option.setAttribute('aria-pressed', selected.get(group).has(option.dataset.filterValue) ? 'true' : 'false');
    });
    menus.forEach(menu => {
      const size = selected.get(menu.dataset.filterGroup).size;
      menu.querySelector('.filter-selection-count').textContent = size ? ` (${size})` : '';
    });

    activeList.replaceChildren();
    selected.forEach((values, group) => values.forEach(value => {
      const source = optionFor(group, value);
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'active-filter';
      chip.textContent = `${source.textContent} ×`;
      chip.setAttribute('aria-label', `Remove ${source.textContent} filter`);
      chip.addEventListener('click', () => {
        values.delete(value);
        render();
      });
      activeList.append(chip);
    }));
    if (availability.checked) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'active-filter';
      chip.textContent = 'Available now ×';
      chip.setAttribute('aria-label', 'Remove Available now filter');
      chip.addEventListener('click', () => {
        availability.checked = false;
        render();
      });
      activeList.append(chip);
    }

    let visible = 0;
    cards.forEach(card => {
      card.hidden = !cardMatches(card);
      if (!card.hidden) visible += 1;
    });
    resultCount.textContent = `${visible} ${visible === 1 ? 'work' : 'works'}`;
    clearButton.hidden = activeList.childElementCount === 0;
    updateUrl();
  };

  options.forEach(option => option.addEventListener('click', () => {
    const group = option.closest('.filter-menu').dataset.filterGroup;
    const values = selected.get(group);
    const value = option.dataset.filterValue;
    values.has(value) ? values.delete(value) : values.add(value);
    render();
  }));
  availability.addEventListener('change', render);
  clearButton.addEventListener('click', () => {
    selected.forEach(values => values.clear());
    availability.checked = false;
    render();
  });
  menus.forEach(menu => menu.addEventListener('toggle', () => {
    if (menu.open) menus.forEach(other => { if (other !== menu) other.open = false; });
  }));
  document.addEventListener('click', event => {
    if (!artworkFilters.contains(event.target)) menus.forEach(menu => { menu.open = false; });
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') menus.forEach(menu => { menu.open = false; });
  });

  loadState();
  render();
}
