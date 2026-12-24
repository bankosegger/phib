/* Renders an Instagram post the way phib shows it: the author, the caption, the
 * photos and videos (side by side in a carousel when there are several, as on
 * instagram.com) and the counts. Like public/post.js does for tweets, the page
 * a short link opens renders it on the server (lib/watch.js) and the home page
 * in the browser (public/script.js), from the same post object, so both look
 * alike. In the browser it also runs the download buttons, which save each
 * file under a name like cobalt's, instagram_<shortcode>.mp4; public/post.js
 * runs the carousel, which tweets share. Media load through phib's /media
 * proxy, since Instagram's media servers refuse to show their files on other
 * sites. */
(function (root, factory) {
  const isModule = typeof module === 'object' && module.exports;
  const PhibInstagram = factory(isModule ? require('./post') : root.PhibPost);
  if (isModule) {
    module.exports = PhibInstagram;
  } else {
    root.PhibInstagram = PhibInstagram;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (PhibPost) {
  'use strict';

  const { escapeHtml, safeHref, mediaUrl, ratio, renderAvatar, renderNames, renderRichText } = PhibPost;

  // The picture that stands for a post in link previews: its first photo or the
  // first frame of its first video.
  function thumbnail(post) {
    const item = Array.isArray(post.media) ? post.media[0] : undefined;
    if (item) {
      return item.type === 'video' ? item.thumbnail || post.author.avatar : item.url;
    }
    return post.author.avatar;
  }

  // What a download is saved as, the way cobalt names Instagram files:
  // instagram_<shortcode>.mp4, numbered from 1 for posts with several.
  function fileName(post, item, index) {
    const code = /^[\w-]+$/.test(post.shortcode) ? post.shortcode : 'post';
    const number = post.media.length > 1 ? `_${index + 1}` : '';
    return `instagram_${code}${number}.${item.type === 'video' ? 'mp4' : 'jpg'}`;
  }

  // The download button in a photo's or video's corner. It links to the file
  // on Instagram's servers, which opens it when the download can't run here.
  function renderDownload(post, item, index) {
    const href = safeHref(item.url);
    if (!href) {
      return '';
    }
    const what = item.type === 'video' ? 'video' : 'photo';
    const label = post.media.length > 1 ? `Download ${what} ${index + 1} of ${post.media.length}` : `Download ${what}`;
    return `<a class="media-download" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" download="${escapeHtml(fileName(post, item, index))}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">download</a>`;
  }

  // A photo or video in a frame of its shape; in a carousel, the frame takes the
  // carousel's size instead. Only the first one loads before it's scrolled to.
  function renderFrame(post, item, index) {
    const picture = item.type === 'video' ? item.thumbnail : item.url;
    const src = picture ? escapeHtml(mediaUrl(picture)) : '';
    const lazy = index > 0 ? ' loading="lazy"' : '';
    let content;
    if (item.type === 'video') {
      const label = item.alt ? ` aria-label="${escapeHtml(item.alt)}"` : '';
      content = `<video class="tweet-video" src="${escapeHtml(mediaUrl(item.url))}"${src ? ` poster="${src}"` : ''} controls playsinline preload="${index === 0 ? 'metadata' : 'none'}"${label}></video>`;
    } else {
      content = `<img class="tweet-photo" src="${src}" alt="${escapeHtml(item.alt || '')}"${lazy} />`;
    }
    return `<div class="tweet-media" style="--ratio: ${ratio(item.width, item.height)}">${content}${renderDownload(post, item, index)}</div>`;
  }

  // Several photos and videos share a carousel (see public/post.js), as tall
  // as the first one at full width, as Instagram sizes its carousels.
  function renderCarousel(post) {
    const { media } = post;
    return PhibPost.renderCarousel(
      media.map((item, index) => renderFrame(post, item, index)),
      { aspect: ratio(media[0].width, media[0].height), label: `${media.length} photos and videos` }
    );
  }

  function renderMedia(post) {
    const media = Array.isArray(post.media) ? post.media : [];
    if (media.length === 0) {
      return '';
    }
    return media.length === 1 ? renderFrame(post, media[0], 0) : renderCarousel(post);
  }

  function renderAuthor(post, locale) {
    const { author } = post;
    const href = safeHref(author.url) || `https://www.instagram.com/${encodeURIComponent(author.handle)}/`;
    return `<div class="tweet-author">${renderAvatar(author)}${renderNames(post, { href, locale, extra: post.location })}</div>`;
  }

  // Long captions fold behind Show more, which public/post.js runs.
  function renderText(post) {
    if (!post.text) {
      return '';
    }
    const long = post.text.length > 280 || post.text.split('\n').length > 6;
    const html = `<p class="tweet-text"${long ? ' data-long' : ''}>${renderRichText(post.text, post.links)}</p>`;
    return long ? `${html}<button type="button" class="text-btn text-more" hidden>Show more</button>` : html;
  }

  // Accounts can hide likes and views, which are then left out.
  function renderFooter(post) {
    const stats = post.stats || {};
    const href = safeHref(post.url);
    return PhibPost.renderFooter(
      [
        [stats.likes, 'like'],
        [stats.comments, 'comment'],
        [stats.views, 'view'],
      ],
      href ? [`<a href="${escapeHtml(href)}" target="_blank" rel="noopener">View on Instagram</a>`] : []
    );
  }

  // The inside of an <article class="tweet">: the whole post as phib shows it.
  // locale formats the date.
  function renderPost(post, { locale } = {}) {
    return [renderAuthor(post, locale), renderText(post), renderMedia(post), renderFooter(post)].join('');
  }

  // In the browser ------------------------------------------------------------

  // Saves a photo or video under its file name. The file comes through phib's
  // proxy, which hands out videos a few megabytes at a time, so it's fetched in
  // as many pieces as that takes and put back together; the button counts up as
  // they come in. If it fails, the button opens the file on Instagram's
  // servers instead, where it can be saved from the browser's player.
  async function download(link) {
    if (link.getAttribute('aria-busy') === 'true') {
      return;
    }
    link.setAttribute('aria-busy', 'true');
    try {
      const source = mediaUrl(link.getAttribute('href'));
      const parts = [];
      let type = '';
      let start = 0;
      let total = Infinity;
      while (start < total) {
        const res = await fetch(source, { headers: { Range: `bytes=${start}-` } });
        // Past the end of a file whose size wasn't given.
        if (res.status === 416 && parts.length > 0) {
          break;
        }
        if (res.status !== 200 && res.status !== 206) {
          throw new Error(`The file answered ${res.status}.`);
        }
        type = res.headers.get('content-type') || type;
        const part = await res.blob();
        parts.push(part);
        if (res.status === 200 || part.size === 0) {
          break;
        }
        const range = /\/(\d+)$/.exec(res.headers.get('content-range') || '');
        total = range ? Number(range[1]) : Infinity;
        start += part.size;
        if (range) {
          link.textContent = `${Math.min(Math.round((start / total) * 100), 100)}%`;
        }
      }
      const url = URL.createObjectURL(new Blob(parts, { type }));
      const save = document.createElement('a');
      save.href = url;
      save.download = link.getAttribute('download') || 'instagram';
      document.body.append(save);
      save.click();
      save.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      link.textContent = 'download';
    } catch {
      link.dataset.failed = 'true';
      link.textContent = 'open file';
      link.title = 'Could not download this file here. Click again to open it instead.';
      link.removeAttribute('aria-label');
    } finally {
      link.removeAttribute('aria-busy');
    }
  }

  function onClick(event) {
    const link = event.target instanceof Element ? event.target.closest('a.media-download') : null;
    // Clicks that open the link in a new tab or window still do.
    if (link && !link.dataset.failed && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      event.preventDefault();
      download(link);
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('click', onClick);
  }

  return { renderPost, thumbnail, fileName };
});
