(() => {
  const OWNER = 'marketingactsonevn-dot';
  const REPO = 'sky-engine';
  const RELEASE_API = `https://api.github.com/repos/${OWNER}/${REPO}/releases/latest`;

  function setText(selector, value) {
    if (!value) return;
    document.querySelectorAll(selector).forEach((el) => {
      el.textContent = value;
    });
  }

  function setHref(selector, value) {
    if (!value || !value.startsWith('https://')) return;
    document.querySelectorAll(selector).forEach((el) => {
      el.setAttribute('href', value);
    });
  }

  function formatSizeMb(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return null;
    return `${Math.round(bytes / (1024 * 1024))} MB`;
  }

  function shortVersion(version) {
    const parts = String(version).replace(/^v/i, '').split('.');
    return parts.length >= 2 ? `${parts[0]}.${parts[1]}` : version;
  }

  // Copy buttons for Terminal commands
  document.querySelectorAll('[data-copy-target]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-copy-target');
      const box = id ? document.getElementById(id) : null;
      if (!box) return;
      const text = box.textContent?.trim() ?? '';
      try {
        await navigator.clipboard.writeText(text);
        const orig = btn.textContent;
        btn.textContent = 'Đã chép';
        setTimeout(() => {
          btn.textContent = orig;
        }, 1600);
      } catch {
        // Clipboard permission denied: leave static code selectable
      }
    });
  });

  // Live-sync latest GitHub Release metadata (progressive enhancement; static fallback already valid)
  fetch(RELEASE_API, { headers: { Accept: 'application/vnd.github+json' } })
    .then((res) => (res.ok ? res.json() : null))
    .then((release) => {
      if (!release || !Array.isArray(release.assets)) return;
      const dmg = release.assets.find((a) => String(a.name || '').toLowerCase().endsWith('.dmg'));
      const ver = String(release.tag_name || '').replace(/^v/i, '');
      if (ver) {
        setText('[data-release-version]', ver);
        setText('[data-release-short]', shortVersion(ver));
      }
      if (release.html_url) {
        setHref('[data-notes-link]', release.html_url);
      }
      if (release.published_at) {
        const d = new Date(release.published_at);
        if (!Number.isNaN(d.getTime())) {
          setText('[data-release-date]', d.toISOString().slice(0, 10));
        }
      }
      if (dmg && dmg.browser_download_url) {
        setHref('[data-download-link]', dmg.browser_download_url);
        setText('[data-release-asset]', dmg.name);
        const sz = formatSizeMb(dmg.size);
        if (sz) setText('[data-release-size]', sz);
        const shaCmd = document.getElementById('cmd-sha');
        if (shaCmd) shaCmd.textContent = `shasum -a 256 ~/Downloads/${dmg.name}`;
        // GitHub API v2026 exposes asset digest ("sha256:...") directly when available
        if (typeof dmg.digest === 'string' && dmg.digest.startsWith('sha256:')) {
          setText('[data-release-sha]', dmg.digest.slice('sha256:'.length));
        }
        const preview = document.querySelector('[data-manifest-preview]');
        if (preview && ver) {
          preview.textContent = JSON.stringify(
            {
              version: ver,
              minMacos: '13.3',
              url: dmg.browser_download_url,
            },
            null,
            2,
          );
        }
      }
    })
    .catch(() => {
      // Offline or API rate limit: static release values stay intact
    });
})();
