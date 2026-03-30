// LinkedIn — I Know This Person
// Content script: scans LinkedIn pages for profile links, injects mark/unmark buttons,
// highlights known people, and sorts them to the top of lists.

(function () {
  "use strict";

  // --- State ---
  const knownPeople = new Map(); // slug -> name
  let scanTimeout = null;
  let lastUrl = location.href;

  function debugLog(msg) {
    console.log("[LIKP] " + msg);
  }

  // --- Storage ---

  function loadKnown() {
    return new Promise((resolve) => {
      chrome.storage.sync.get("known", (result) => {
        knownPeople.clear();
        if (result.known) {
          for (const [slug, name] of Object.entries(result.known)) {
            knownPeople.set(slug, name);
          }
        }
        resolve();
      });
    });
  }

  function saveKnown() {
    const obj = Object.fromEntries(knownPeople);
    chrome.storage.sync.set({ known: obj });
  }

  function isKnown(slug) {
    return knownPeople.has(slug);
  }

  function togglePerson(slug, name) {
    if (isKnown(slug)) {
      knownPeople.delete(slug);
    } else {
      knownPeople.set(slug, name);
    }
    saveKnown();
    updateAllVisuals();
  }

  // Keep in sync across tabs
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync" && changes.known) {
      knownPeople.clear();
      if (changes.known.newValue) {
        for (const [slug, name] of Object.entries(changes.known.newValue)) {
          knownPeople.set(slug, name);
        }
      }
      updateAllVisuals();
    }
  });

  // --- URL / Slug extraction ---

  function extractSlug(anchor) {
    const href = anchor.href || anchor.getAttribute("href");
    if (!href) return null;
    const match = href.match(/\/in\/([a-zA-Z0-9\-_%]+)/);
    if (!match) return null;
    return decodeURIComponent(match[1])
      .replace(/\/+$/, "")
      .toLowerCase();
  }

  function getProfileSlugFromUrl() {
    const match = location.pathname.match(/^\/in\/([a-zA-Z0-9\-_%]+)/);
    if (!match) return null;
    return decodeURIComponent(match[1])
      .replace(/\/+$/, "")
      .toLowerCase();
  }

  // --- Card container detection ---

  const CARD_SELECTORS = [
    "li.reusable-search__result-container",
    ".entity-result",
    ".mn-connection-card",
    ".discover-entity-type-card",
    ".feed-shared-actor",
    ".scaffold-finite-scroll__content > li",
    ".reusable-search__result-container",
    ".pvs-list__paged-list-item",
    ".artdeco-card",
    "li.mn-connection-card__container",
    "li",
  ].join(", ");

  function findCard(el) {
    return el.closest(CARD_SELECTORS);
  }

  // --- List container detection (for sorting) ---

  const LIST_SELECTORS = [
    ".reusable-search__entity-result-list",
    "ul.reusable-search__entity-result-list",
    ".scaffold-finite-scroll__content > ul",
    ".scaffold-finite-scroll__content",
    ".mn-connections__list",
    ".discover-entity-type-card__container",
    ".artdeco-list",
  ];

  // --- DOM injection ---

  function createToggleButton(slug, name) {
    const btn = document.createElement("button");
    btn.className = "likp-toggle-btn";
    if (isKnown(slug)) btn.classList.add("likp-active");
    btn.dataset.likpSlug = slug;
    btn.dataset.likpName = name;
    btn.title = isKnown(slug)
      ? "Unmark — I don't know this person"
      : "Mark — I know this person";
    btn.textContent = "\u2713";
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      togglePerson(slug, name);
    });
    return btn;
  }

  function createBadge() {
    const badge = document.createElement("span");
    badge.className = "likp-badge";
    badge.textContent = "\u2713";
    badge.title = "You know this person";
    return badge;
  }

  function createProfileButton(slug, name) {
    const btn = document.createElement("button");
    btn.className = "likp-profile-btn";
    btn.id = "likp-profile-btn";
    if (isKnown(slug)) btn.classList.add("likp-active");
    btn.textContent = isKnown(slug)
      ? "\u2713 I Know This Person"
      : "\u2606 Mark as Known";
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      togglePerson(slug, name);
    });
    return btn;
  }

  // --- Name link identification ---

  function isNameLink(anchor) {
    const text = anchor.textContent.trim();
    if (!text || text.length < 2) return false;
    if (
      anchor.children.length === 1 &&
      (anchor.children[0].tagName === "IMG" ||
        anchor.children[0].tagName === "svg")
    )
      return false;
    const lower = text.toLowerCase();
    if (
      lower === "view profile" ||
      lower === "see all" ||
      lower === "show more"
    )
      return false;
    return true;
  }

  function getNameFromLink(anchor) {
    let name = "";
    for (const node of anchor.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        name += node.textContent;
      } else if (
        node.nodeType === Node.ELEMENT_NODE &&
        !node.classList.contains("likp-badge") &&
        !node.classList.contains("likp-toggle-btn") &&
        node.tagName !== "BUTTON"
      ) {
        name += node.textContent;
      }
    }
    return name.trim().replace(/\s+/g, " ");
  }

  // --- Main scan ---

  function scanPage() {
    const links = document.querySelectorAll(
      'a[href*="/in/"]:not([data-likp-processed])'
    );

    debugLog("scan: " + links.length + " new links, " + knownPeople.size + " known [" + [...knownPeople.keys()].join(", ") + "]");

    for (const link of links) {
      const slug = extractSlug(link);
      if (!slug) continue;
      if (!isNameLink(link)) {
        link.dataset.likpProcessed = "skip";
        continue;
      }

      link.dataset.likpProcessed = "true";
      link.dataset.likpSlug = slug;

      const name = getNameFromLink(link);

      const existingBtn = link.parentElement?.querySelector(
        `.likp-toggle-btn[data-likp-slug="${CSS.escape(slug)}"]`
      );
      if (!existingBtn) {
        const btn = createToggleButton(slug, name || slug);
        link.after(btn);
      }

      if (isKnown(slug)) {
        if (!link.querySelector(".likp-badge")) {
          link.appendChild(createBadge());
        }
        const card = findCard(link);
        if (card) card.classList.add("likp-known-card");
      }
    }

    injectProfileButton();
    sortKnownToTop();
  }

  // --- Profile page button ---

  function injectProfileButton() {
    const slug = getProfileSlugFromUrl();
    if (!slug) return;
    if (document.getElementById("likp-profile-btn")) return;

    const h1 = document.querySelector(
      ".pv-top-card h1, .ph5 h1, .mt2 h1, h1.text-heading-xlarge"
    );
    if (!h1) return;

    const name = h1.textContent.trim();
    const actionBar =
      h1.closest(".pv-top-card")?.querySelector(".pvs-profile-actions") ||
      h1
        .closest(".mt2, .ph5, .pv-top-card")
        ?.querySelector(
          '.pvs-profile-actions, [class*="action"], .mt2 .display-flex'
        ) ||
      h1.parentElement;

    if (actionBar) {
      actionBar.appendChild(createProfileButton(slug, name));
    }
  }

  // --- Visual updates (after toggle) ---

  function updateAllVisuals() {
    const processed = document.querySelectorAll(
      'a[data-likp-processed="true"]'
    );
    for (const link of processed) {
      const slug = link.dataset.likpSlug;
      if (!slug) continue;

      const known = isKnown(slug);

      const existingBadge = link.querySelector(".likp-badge");
      if (known && !existingBadge) {
        link.appendChild(createBadge());
      } else if (!known && existingBadge) {
        existingBadge.remove();
      }

      const card = findCard(link);
      if (card) {
        card.classList.toggle("likp-known-card", known);
      }

      const btn = link.parentElement?.querySelector(
        `.likp-toggle-btn[data-likp-slug="${CSS.escape(slug)}"]`
      );
      if (btn) {
        btn.classList.toggle("likp-active", known);
        btn.title = known
          ? "Unmark \u2014 I don't know this person"
          : "Mark \u2014 I know this person";
      }
    }

    const profileBtn = document.getElementById("likp-profile-btn");
    if (profileBtn) {
      const slug = getProfileSlugFromUrl();
      if (slug) {
        const known = isKnown(slug);
        profileBtn.classList.toggle("likp-active", known);
        profileBtn.textContent = known
          ? "\u2713 I Know This Person"
          : "\u2606 Mark as Known";
      }
    }

    sortKnownToTop();
  }

  // --- Primary slug detection ---
  // The primary person in a card is the slug that appears most frequently
  // (avatar link + name link both point to them). This ignores "mutual connection"
  // mentions like "John and 3 others know this person".

  function getPrimarySlug(element) {
    const links = element.querySelectorAll('a[href*="/in/"]');
    const counts = {};
    for (const link of links) {
      const slug = extractSlug(link);
      if (slug) counts[slug] = (counts[slug] || 0) + 1;
    }
    let best = null;
    let bestCount = 0;
    for (const [slug, count] of Object.entries(counts)) {
      if (count > bestCount) { bestCount = count; best = slug; }
    }
    return best;
  }

  // --- Sorting ---

  function sortContainer(container, label) {
    const items = Array.from(container.children).filter(
      (el) => !el.classList.contains("likp-divider")
    );
    if (items.length < 2) return;

    const knownItems = [];
    const unknownItems = [];

    for (const item of items) {
      const primarySlug = getPrimarySlug(item);
      if (primarySlug && isKnown(primarySlug)) {
        knownItems.push(item);
      } else {
        unknownItems.push(item);
      }
    }

    debugLog("  sort [" + label + "] " + container.tagName + "." + container.className.split(" ")[0] + " -> " + knownItems.length + " known / " + unknownItems.length + " unknown of " + items.length);

    if (knownItems.length === 0) return;

    const allItems = [...knownItems, ...unknownItems];
    const currentOrder = items;
    let alreadySorted = true;
    for (let i = 0; i < allItems.length; i++) {
      if (allItems[i] !== currentOrder[i]) {
        alreadySorted = false;
        break;
      }
    }
    if (alreadySorted) {
      debugLog("  already sorted");
      return;
    }

    debugLog("  REORDERING!");
    for (const item of knownItems) {
      container.appendChild(item);
    }
    for (const item of unknownItems) {
      container.appendChild(item);
    }
  }

  function isFeedPage() {
    return location.pathname === "/feed" || location.pathname === "/feed/";
  }

  function sortKnownToTop() {
    // Don't reorder the news feed
    if (isFeedPage()) return;

    const processed = document.querySelectorAll('a[data-likp-processed="true"]');
    debugLog("sortKnownToTop: " + processed.length + " processed links");

    const tried = new Set();

    for (const link of processed) {
      // Walk up through ancestors looking for a list container
      let el = link.parentElement;
      let depth = 0;
      while (el && depth < 15) {
        if (el === document.body) break;
        if (!tried.has(el)) {
          // Count how many direct children of this element contain a /in/ link
          let childrenWithLinks = 0;
          for (const child of el.children) {
            if (child.querySelector('a[href*="/in/"]')) {
              childrenWithLinks++;
            }
          }
          if (childrenWithLinks >= 3) {
            tried.add(el);
            sortContainer(el, "walk-depth-" + depth);
            break; // found the list for this link, stop walking
          }
        } else {
          break; // already tried this ancestor
        }
        el = el.parentElement;
        depth++;
      }
    }

    if (tried.size === 0) {
      debugLog("no list containers found");
    }
  }

  // --- Fetch known people from all pages of paginated results ---

  let fetchingPages = false;

  function isMutualConnectionsPage() {
    return (
      location.pathname.includes("/search/results/people") &&
      location.search.includes("connectionOf")
    );
  }

  function buildPageUrl(page) {
    const url = new URL(location.href);
    url.searchParams.set("page", page);
    return url.toString();
  }

  async function fetchKnownFromAllPages() {
    if (fetchingPages) return;
    if (!isMutualConnectionsPage()) return;

    // Check if cross-page search is enabled
    const settings = await new Promise((r) =>
      chrome.storage.sync.get("settings", (res) => r(res.settings || {}))
    );
    if (!settings.crossPageSearch) return;

    fetchingPages = true;
    debugLog("pagination: scanning all pages for known people...");

    // Find total page count from pagination buttons on current page
    const pageButtons = document.querySelectorAll(
      'button[aria-label*="Page"], li.artdeco-pagination__indicator button'
    );
    let maxPage = 1;
    for (const btn of pageButtons) {
      const num = parseInt(btn.textContent.trim(), 10);
      if (num > maxPage) maxPage = num;
    }

    // Also check if there's a "..." or next button suggesting more pages
    const currentPage = parseInt(
      new URL(location.href).searchParams.get("page") || "1",
      10
    );

    debugLog("pagination: current page " + currentPage + ", max page button: " + maxPage);

    if (maxPage <= 1) {
      fetchingPages = false;
      return;
    }

    // Show progress bar
    let completedPages = 0;
    const totalPages = maxPage - 1;
    const bar = document.createElement("div");
    bar.id = "likp-progress";
    bar.style.cssText = "position:fixed;top:52px;left:0;right:0;z-index:999999;height:4px;background:#e0e0e0;";
    const fill = document.createElement("div");
    fill.style.cssText = "height:100%;width:0%;background:#4caf50;transition:width 0.2s;";
    bar.appendChild(fill);
    document.body.appendChild(bar);

    function updateProgress() {
      completedPages++;
      fill.style.width = Math.round((completedPages / totalPages) * 100) + "%";
    }

    // Find the list container NOW before async fetches (it may get re-rendered later)
    // Don't rely on processed flags — just find any element with 3+ children containing profile links
    let container = null;
    const allPageLinks = document.querySelectorAll('a[href*="/in/"]');
    for (const link of allPageLinks) {
      let el = link.parentElement;
      let depth = 0;
      while (el && depth < 15) {
        if (el === document.body) break;
        let childrenWithLinks = 0;
        for (const child of el.children) {
          if (child.querySelector('a[href*="/in/"]')) childrenWithLinks++;
        }
        if (childrenWithLinks >= 3) {
          container = el;
          break;
        }
        el = el.parentElement;
        depth++;
      }
      if (container) break;
    }

    if (!container) {
      debugLog("pagination: could not find list container before fetching, aborting");
      fetchingPages = false;
      return;
    }
    debugLog("pagination: found container before fetch: " + container.tagName + "." + container.className.split(" ")[0] + " with " + container.children.length + " children");

    // Fetch all other pages in parallel
    const knownCards = []; // {slug, element}
    const seenSlugs = new Set();

    async function fetchPage(page) {
      debugLog("pagination: fetching page " + page + "...");
      try {
        const resp = await fetch(buildPageUrl(page), {
          credentials: "same-origin",
        });
        const html = await resp.text();
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, "text/html");

        const allLinks = doc.querySelectorAll('a[href*="/in/"]');
        let remoteContainer = null;
        for (const link of allLinks) {
          let el = link.parentElement;
          let depth = 0;
          while (el && depth < 15) {
            if (el === doc.body) break;
            let childrenWithLinks = 0;
            for (const child of el.children) {
              if (child.querySelector('a[href*="/in/"]')) childrenWithLinks++;
            }
            if (childrenWithLinks >= 3) {
              remoteContainer = el;
              break;
            }
            el = el.parentElement;
            depth++;
          }
          if (remoteContainer) break;
        }

        if (!remoteContainer) {
          debugLog("pagination: page " + page + " - no list container found");
          return;
        }

        // Find all profile links anywhere in the remote container
        const remoteProfileLinks = remoteContainer.querySelectorAll('a[href*="/in/"]');
        debugLog("pagination: page " + page + " - container has " + remoteContainer.children.length + " children, " + remoteProfileLinks.length + " profile links");

        // Collect slugs from this page
        const pageSlugs = new Set();
        for (const rLink of remoteProfileLinks) {
          const rHref = rLink.getAttribute("href") || "";
          const rMatch = rHref.match(/\/in\/([a-zA-Z0-9\-_%]+)/);
          if (rMatch) pageSlugs.add(decodeURIComponent(rMatch[1]).replace(/\/+$/, "").toLowerCase());
        }
        debugLog("pagination: page " + page + " slugs: " + [...pageSlugs].slice(0, 5).join(", ") + (pageSlugs.size > 5 ? "..." : ""));

        for (const child of remoteContainer.children) {
          // Collect all unique slugs in this card
          const links = child.querySelectorAll('a[href*="/in/"]');
          const cardSlugs = new Set();
          for (const link of links) {
            const href = link.getAttribute("href") || "";
            const match = href.match(/\/in\/([a-zA-Z0-9\-_%]+)/);
            if (match) cardSlugs.add(decodeURIComponent(match[1]).replace(/\/+$/, "").toLowerCase());
          }
          // The card's primary person is the slug that appears most frequently
          // (name link + avatar link both point to the same person)
          const slugCounts = {};
          for (const link of links) {
            const href = link.getAttribute("href") || "";
            const match = href.match(/\/in\/([a-zA-Z0-9\-_%]+)/);
            if (match) {
              const s = decodeURIComponent(match[1]).replace(/\/+$/, "").toLowerCase();
              slugCounts[s] = (slugCounts[s] || 0) + 1;
            }
          }
          // Primary person = most linked slug in the card
          let primarySlug = null;
          let maxCount = 0;
          for (const [s, c] of Object.entries(slugCounts)) {
            if (c > maxCount) { maxCount = c; primarySlug = s; }
          }
          if (!primarySlug) continue;
          if (!isKnown(primarySlug)) continue;
          if (seenSlugs.has(primarySlug)) continue;
          seenSlugs.add(primarySlug);
          debugLog("pagination: found known person " + primarySlug + " on page " + page);
          knownCards.push({ slug: primarySlug, element: child });
        }
      } catch (e) {
        debugLog("pagination: error fetching page " + page + ": " + e.message);
      }
      updateProgress();
    }

    // Stagger requests
    const pages = [];
    for (let page = 1; page <= maxPage; page++) {
      if (page === currentPage) continue;
      pages.push(page);
    }
    // Stagger requests: fire all but with 100ms delay between each
    const fetchPromises = pages.map((page, i) =>
      new Promise((r) => setTimeout(r, i * 100)).then(() => fetchPage(page))
    );
    await Promise.all(fetchPromises);

    // Remove progress bar
    setTimeout(() => bar.remove(), 300);

    debugLog("pagination: found " + knownCards.length + " known people on other pages");

    if (knownCards.length === 0) {
      fetchingPages = false;
      return;
    }

    // Re-verify container is still in the DOM (LinkedIn may have re-rendered)
    if (!document.body.contains(container)) {
      debugLog("pagination: container was removed from DOM during fetch, aborting");
      fetchingPages = false;
      return;
    }

    // Insert the cards at the top of the container
    let injectedCount = 0;
    for (const { slug, element } of knownCards) {
      // Skip if this person is already the primary subject of a card in the results
      let alreadyInResults = false;
      for (const child of container.children) {
        if (getPrimarySlug(child) === slug) {
          alreadyInResults = true;
          break;
        }
      }
      if (alreadyInResults) {
        debugLog("pagination: skipping " + slug + " (already a primary result)");
        continue;
      }

      // Import the node from the parsed document into the live document
      const imported = document.importNode(element, true);

      // Sanitize: remove scripts and inline event handlers
      imported.querySelectorAll("script").forEach((s) => s.remove());
      imported.querySelectorAll("*").forEach((el) => {
        for (const attr of [...el.attributes]) {
          if (attr.name.startsWith("on")) {
            el.removeAttribute(attr.name);
          }
        }
      });

      container.insertBefore(imported, container.firstChild);
      injectedCount++;
      debugLog("pagination: injected card for " + slug);
    }

    if (injectedCount > 0) {
      debugLog("pagination: done, injected " + injectedCount + " cards");
      scanPage();
    }

    fetchingPages = false;
  }

  // --- MutationObserver ---

  function startObserver() {
    const observer = new MutationObserver((mutations) => {
      let shouldScan = false;
      for (const mutation of mutations) {
        if (mutation.addedNodes.length > 0) {
          shouldScan = true;
          break;
        }
      }
      if (shouldScan) {
        clearTimeout(scanTimeout);
        scanTimeout = setTimeout(scanPage, 200);
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  // --- SPA navigation detection ---

  function startUrlWatcher() {
    setInterval(() => {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        document.querySelectorAll("[data-likp-processed]").forEach((el) => {
          el.removeAttribute("data-likp-processed");
        });
        const oldBtn = document.getElementById("likp-profile-btn");
        if (oldBtn) oldBtn.remove();
        document
          .querySelectorAll(".likp-divider")
          .forEach((el) => el.remove());
        setTimeout(() => {
          scanPage();
          setTimeout(fetchKnownFromAllPages, 1500);
        }, 500);
      }
    }, 500);
  }

  // --- Init ---

  async function init() {
    await loadKnown();
    debugLog("init: loaded " + knownPeople.size + " known people, url: " + location.href);
    scanPage();
    setTimeout(fetchKnownFromAllPages, 1500);
    startObserver();
    startUrlWatcher();
  }

  init();
})();
