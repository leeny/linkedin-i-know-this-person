// LinkedIn — I Know This Person — Popup

(function () {
  "use strict";

  const countEl = document.getElementById("count");
  const searchEl = document.getElementById("search");
  const listEl = document.getElementById("list");
  const emptyEl = document.getElementById("empty");
  const noResultsEl = document.getElementById("no-results");

  let allPeople = []; // [{slug, name}]

  function loadPeople() {
    chrome.storage.sync.get("known", (result) => {
      allPeople = [];
      if (result.known) {
        for (const [slug, name] of Object.entries(result.known)) {
          allPeople.push({ slug, name });
        }
      }
      allPeople.sort((a, b) => a.name.localeCompare(b.name));
      countEl.textContent = allPeople.length;
      render();
    });
  }

  function render() {
    const query = searchEl.value.trim().toLowerCase();
    const filtered = query
      ? allPeople.filter(
          (p) =>
            p.name.toLowerCase().includes(query) ||
            p.slug.toLowerCase().includes(query)
        )
      : allPeople;

    listEl.innerHTML = "";

    if (allPeople.length === 0) {
      emptyEl.style.display = "";
      noResultsEl.style.display = "none";
      return;
    }

    emptyEl.style.display = "none";

    if (filtered.length === 0) {
      noResultsEl.style.display = "";
      return;
    }

    noResultsEl.style.display = "none";

    for (const person of filtered) {
      const row = document.createElement("div");
      row.className = "person";

      const info = document.createElement("div");
      info.className = "person-info";

      const nameLink = document.createElement("a");
      nameLink.className = "person-name";
      nameLink.textContent = person.name;
      nameLink.href = `https://www.linkedin.com/in/${encodeURIComponent(person.slug)}/`;
      nameLink.target = "_blank";
      nameLink.rel = "noopener";

      const slug = document.createElement("div");
      slug.className = "person-slug";
      slug.textContent = `/in/${person.slug}`;

      info.appendChild(nameLink);
      info.appendChild(slug);

      const removeBtn = document.createElement("button");
      removeBtn.className = "remove-btn";
      removeBtn.textContent = "✕";
      removeBtn.title = `Remove ${person.name}`;
      removeBtn.addEventListener("click", () => removePerson(person.slug));

      row.appendChild(info);
      row.appendChild(removeBtn);
      listEl.appendChild(row);
    }
  }

  function removePerson(slug) {
    chrome.storage.sync.get("known", (result) => {
      const known = result.known || {};
      delete known[slug];
      chrome.storage.sync.set({ known }, () => {
        loadPeople();
      });
    });
  }

  // Search
  searchEl.addEventListener("input", render);

  // Stay in sync if another tab changes storage while popup is open
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync" && changes.known) {
      loadPeople();
    }
  });

  // Settings toggle
  const crossPageToggle = document.getElementById("cross-page-toggle");

  chrome.storage.sync.get("settings", (result) => {
    const settings = result.settings || {};
    crossPageToggle.checked = !!settings.crossPageSearch;
  });

  crossPageToggle.addEventListener("change", () => {
    chrome.storage.sync.get("settings", (result) => {
      const settings = result.settings || {};
      settings.crossPageSearch = crossPageToggle.checked;
      chrome.storage.sync.set({ settings });
    });
  });

  // Init
  loadPeople();
})();
