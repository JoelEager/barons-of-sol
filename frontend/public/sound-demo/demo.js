(() => {
  const catalog = window.SOUND_DEMO_CATALOG;
  const catalogEl = document.getElementById("catalog");
  const sequencesEl = document.getElementById("sequences");
  const summaryEl = document.getElementById("selectionSummary");
  const selectionCountEl = document.getElementById("selectionCount");
  const filterInput = document.getElementById("filterInput");
  const volumeInput = document.getElementById("volumeInput");
  const volumeOutput = document.getElementById("volumeOutput");
  const messageEl = document.getElementById("message");
  const pickerEl = document.getElementById("libraryPicker");
  const pickerClose = document.getElementById("pickerClose");
  const pickerSubtitle = document.getElementById("pickerSubtitle");
  const pickerSearch = document.getElementById("pickerSearch");
  const pickerCategory = document.getElementById("pickerCategory");
  const pickerCount = document.getElementById("pickerCount");
  const pickerList = document.getElementById("pickerList");

  if (!catalog) {
    catalogEl.innerHTML = '<div class="empty-results">Sound catalog failed to load.</div>';
    return;
  }

  const selectionsKey = "barons-of-sol.sound-demo.selections.v1";
  const volumeKey = "barons-of-sol.sound-demo.volume.v1";
  const actionByKey = new Map(catalog.actions.map((action) => [action.key, action]));
  const soundById = new Map(catalog.sounds.map((sound) => [sound.id, sound]));
  const categoryById = new Map(catalog.categories.map((category) => [category.id, category]));
  const activePlayback = [];
  const sequenceTimers = new Set();
  let messageTimer;
  let filterText = "";
  let pickerActionKey = null;

  const selections = loadSelections();
  let volume = loadVolume();

  document.getElementById("sourceName").textContent =
    `${catalog.source.name} ${catalog.source.version}`;
  document.getElementById("sourceLicense").textContent =
    `${catalog.source.license}; no attribution required`;
  document.getElementById("sourceLink").href = catalog.source.homepage;

  volumeInput.value = String(volume);
  updateVolumeOutput();
  populatePickerCategories();
  renderAll();

  filterInput.addEventListener("input", () => {
    filterText = filterInput.value.trim().toLowerCase();
    renderCatalog();
  });

  volumeInput.addEventListener("input", () => {
    volume = Number(volumeInput.value);
    localStorage.setItem(volumeKey, String(volume));
    updateVolumeOutput();
    for (const playback of activePlayback) playback.audio.volume = volume;
  });

  document.getElementById("stopButton").addEventListener("click", stopAll);

  document.getElementById("resetButton").addEventListener("click", () => {
    if (!window.confirm("Clear all locally saved sound selections?")) return;
    for (const key of Object.keys(selections)) delete selections[key];
    saveSelections();
    renderAll();
    showMessage("Selections reset.");
  });

  document.getElementById("copyButton").addEventListener("click", async () => {
    const text = JSON.stringify(exportSelections(), null, 2);
    try {
      await copyText(text);
      showMessage("Selections JSON copied to the clipboard.");
    } catch {
      showMessage("Copy failed; use Download JSON instead.", true);
    }
  });

  document.getElementById("downloadButton").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(exportSelections(), null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "barons-of-sol-sound-selections.json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showMessage("Selections JSON downloaded.");
  });

  catalogEl.addEventListener("click", (event) => {
    const pickerButton = event.target.closest("[data-open-picker]");
    if (pickerButton) {
      openPicker(pickerButton.dataset.openPicker);
      return;
    }

    const playButton = event.target.closest("[data-play-action]");
    if (playButton) {
      const sound = findSound(playButton.dataset.playSound);
      if (sound) playSound(sound, playButton);
      return;
    }

    const chooseButton = event.target.closest("[data-choose-action]");
    if (chooseButton) {
      chooseSound(chooseButton.dataset.chooseAction, chooseButton.dataset.chooseSound);
    }
  });

  sequencesEl.addEventListener("click", (event) => {
    const button = event.target.closest("[data-sequence]");
    if (!button) return;
    playSequence(button.dataset.sequence);
  });

  summaryEl.addEventListener("click", (event) => {
    const playButton = event.target.closest("[data-summary-play]");
    if (playButton) {
      const actionKey = playButton.dataset.summaryPlay;
      const soundId = selections[actionKey];
      const sound = soundId ? findSound(soundId) : null;
      if (sound) playSound(sound, playButton);
      return;
    }

    const clearButton = event.target.closest("[data-clear-action]");
    if (clearButton) {
      const actionKey = clearButton.dataset.clearAction;
      delete selections[actionKey];
      saveSelections();
      renderAll();
      showMessage(`Cleared ${actionByKey.get(actionKey)?.title ?? actionKey}.`);
    }
  });

  pickerClose.addEventListener("click", closePicker);

  pickerEl.addEventListener("click", (event) => {
    if (event.target === pickerEl) closePicker();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !pickerEl.hidden) closePicker();
  });

  pickerSearch.addEventListener("input", renderPicker);
  pickerCategory.addEventListener("change", renderPicker);

  pickerList.addEventListener("click", (event) => {
    const playButton = event.target.closest("[data-picker-play]");
    if (playButton) {
      const sound = soundById.get(playButton.dataset.pickerPlay);
      if (sound) playSound(sound, playButton);
      return;
    }

    const chooseButton = event.target.closest("[data-picker-choose]");
    if (chooseButton && pickerActionKey) {
      const actionKey = pickerActionKey;
      chooseSound(actionKey, chooseButton.dataset.pickerChoose);
      closePicker();
    }
  });

  function loadSelections() {
    try {
      const parsed = JSON.parse(localStorage.getItem(selectionsKey) ?? "{}");
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveSelections() {
    localStorage.setItem(selectionsKey, JSON.stringify(selections));
  }

  function loadVolume() {
    const storedText = localStorage.getItem(volumeKey);
    if (storedText === null) return 0.8;
    const stored = Number(storedText);
    return Number.isFinite(stored) && stored >= 0 && stored <= 1 ? stored : 0.8;
  }

  function updateVolumeOutput() {
    volumeOutput.value = `${Math.round(volume * 100)}%`;
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function getSound(soundId) {
    return soundById.get(soundId) ?? null;
  }

  function curatedSounds(action) {
    return action.sounds.map((soundId) => getSound(soundId)).filter(Boolean);
  }

  function displayedSounds(action) {
    const sounds = curatedSounds(action);
    const selectedId = selections[action.key];
    if (!selectedId || action.sounds.includes(selectedId)) return sounds;
    const customSound = getSound(selectedId);
    return customSound ? [customSound, ...sounds] : sounds;
  }

  function findSound(soundId) {
    return getSound(soundId);
  }

  function selectedSound(action) {
    return getSound(selections[action.key]) ?? curatedSounds(action)[0];
  }

  function chooseSound(actionKey, soundId) {
    if (!soundById.has(soundId)) return;
    selections[actionKey] = soundId;
    saveSelections();
    renderAll();
    const action = actionByKey.get(actionKey);
    showMessage(`Selected ${soundId} for ${action?.title ?? actionKey}.`);
  }

  function formatDuration(seconds) {
    return seconds < 1 ? `${Math.round(seconds * 1000)} ms` : `${seconds.toFixed(2)} s`;
  }

  function variantLabel(sound) {
    const parts = Object.entries(sound.variant ?? {}).map(([key, value]) => `${key}: ${value}`);
    return parts.join(" · ");
  }

  function categoryLabel(sound) {
    return categoryById.get(sound.category)?.title ?? sound.category;
  }

  function soundMatches(sound, query) {
    const haystack = [
      sound.id,
      sound.id.replaceAll("-", " "),
      sound.name,
      sound.description,
      sound.category,
      categoryLabel(sound),
      variantLabel(sound),
      ...(sound.useFor ?? []),
    ].join(" ").toLowerCase();
    return haystack.includes(query);
  }

  function actionMatches(action, query) {
    return [action.key, action.title, action.note, action.group]
      .join(" ")
      .toLowerCase()
      .includes(query);
  }

  function visibleSounds(action) {
    const sounds = displayedSounds(action);
    if (!filterText) return sounds;
    if (actionMatches(action, filterText)) return sounds;
    return sounds.filter((sound) => soundMatches(sound, filterText));
  }

  function renderAll() {
    renderSummary();
    renderSequences();
    renderCatalog();
  }

  function renderSummary() {
    const selectedCount = catalog.actions.filter((action) => selections[action.key]).length;
    selectionCountEl.textContent = `${selectedCount}/${catalog.actions.length}`;

    summaryEl.innerHTML = catalog.actions
      .map((action) => {
        const selected = selections[action.key];
        return `
          <div class="selection-row ${selected ? "" : "unselected"}">
            <div>
              <strong>${escapeHtml(action.title)}</strong>
              <code>${escapeHtml(selected ?? "not selected")}</code>
            </div>
            <div>
              ${selected ? `<button type="button" data-summary-play="${escapeHtml(action.key)}" aria-label="Play selected sound for ${escapeHtml(action.title)}">Play</button>` : ""}
              ${selected ? `<button type="button" data-clear-action="${escapeHtml(action.key)}" aria-label="Clear selection for ${escapeHtml(action.title)}">Clear</button>` : ""}
            </div>
          </div>`;
      })
      .join("");
  }

  function renderSequences() {
    sequencesEl.innerHTML = catalog.sequences
      .map((sequence) => {
        const chain = sequence.steps
          .map((actionKey) => {
            const action = actionByKey.get(actionKey);
            return action ? selectedSound(action)?.id ?? actionKey : actionKey;
          })
          .join(" → ");
        const fallbackCount = sequence.steps.filter((actionKey) => !selections[actionKey]).length;
        return `
          <article class="sequence-card">
            <div>
              <h3>${escapeHtml(sequence.title)}</h3>
              <p>${escapeHtml(sequence.note)}</p>
              <p title="${escapeHtml(chain)}">${escapeHtml(chain)}</p>
              <p>${fallbackCount ? `${fallbackCount} fallback${fallbackCount === 1 ? "" : "s"}` : "all selected"}</p>
            </div>
            <button type="button" data-sequence="${escapeHtml(sequence.key)}" aria-label="Play ${escapeHtml(sequence.title)}">Play</button>
          </article>`;
      })
      .join("");
  }

  function renderCatalog() {
    const groups = [];
    for (const action of catalog.actions) {
      const sounds = visibleSounds(action);
      if (!sounds.length) continue;
      let group = groups.find((entry) => entry.name === action.group);
      if (!group) {
        group = { name: action.group, actions: [] };
        groups.push(group);
      }
      group.actions.push({ action, sounds });
    }

    if (!groups.length) {
      catalogEl.innerHTML = '<div class="empty-results">No sounds match that filter.</div>';
      return;
    }

    catalogEl.innerHTML = groups
      .map((group) => {
        const cards = group.actions
          .map(({ action, sounds }) => renderAction(action, sounds))
          .join("");
        return `
          <section class="group-section" aria-label="${escapeHtml(group.name)}">
            <h2 class="group-title">${escapeHtml(group.name)}</h2>
            ${cards}
          </section>`;
      })
      .join("");
  }

  function renderAction(action, sounds) {
    const selected = selections[action.key];
    return `
      <article class="action-card">
        <header class="action-heading">
          <div>
            <h3>${escapeHtml(action.title)}</h3>
            <p>${escapeHtml(action.note)}</p>
          </div>
          <div class="action-tools">
            <span class="selected-pill ${selected ? "" : "empty"}" title="${escapeHtml(selected ?? "not selected")}">
              ${escapeHtml(selected ?? "not selected")}
            </span>
            <button
              class="any-sound-button"
              type="button"
              data-open-picker="${escapeHtml(action.key)}"
              aria-label="Choose any library sound for ${escapeHtml(action.title)}"
            >Any sound...</button>
          </div>
        </header>
        <div class="sound-list">
          ${sounds.map((sound) => renderSound(action, sound, selected === sound.id)).join("")}
        </div>
      </article>`;
  }

  function renderSound(action, sound, selected) {
    const libraryPick = !action.sounds.includes(sound.id);
    const meta = [
      formatDuration(sound.duration),
      categoryLabel(sound),
      variantLabel(sound),
      Number.isFinite(sound.level) ? `${sound.level} LUFS` : "",
    ].filter(Boolean);
    return `
      <div class="sound-row ${selected ? "selected" : ""}">
        <button
          class="play-button"
          type="button"
          data-play-action="${escapeHtml(action.key)}"
          data-play-sound="${escapeHtml(sound.id)}"
          aria-label="Play ${escapeHtml(sound.name)}"
        >Play</button>
        <div>
          <div class="sound-main">
            <strong>${escapeHtml(sound.name)}</strong>
            <code>${escapeHtml(sound.id)}</code>
          </div>
          <p class="sound-description">${escapeHtml(sound.description)}</p>
          <div class="meta-line">
            ${libraryPick ? '<span class="library-pick-badge">library pick</span>' : ""}
            ${meta.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}
          </div>
        </div>
        <button
          class="choose-button ${selected ? "selected" : ""}"
          type="button"
          data-choose-action="${escapeHtml(action.key)}"
          data-choose-sound="${escapeHtml(sound.id)}"
          aria-label="Use ${escapeHtml(sound.id)} for ${escapeHtml(action.title)}"
        >${selected ? "Selected" : "Use"}</button>
      </div>`;
  }

  function populatePickerCategories() {
    pickerCategory.innerHTML = [
      '<option value="">All categories</option>',
      ...catalog.categories.map((category) =>
        `<option value="${escapeHtml(category.id)}">${escapeHtml(category.title)} (${category.count})</option>`,
      ),
    ].join("");
  }

  function openPicker(actionKey) {
    if (!actionByKey.has(actionKey)) return;
    pickerActionKey = actionKey;
    const action = actionByKey.get(actionKey);
    pickerSubtitle.textContent = `Choose any sound from the complete library for ${action.title}.`;
    pickerSearch.value = "";
    pickerCategory.value = "";
    pickerEl.hidden = false;
    document.body.classList.add("picker-open");
    renderPicker();
    window.requestAnimationFrame(() => pickerSearch.focus());
  }

  function closePicker() {
    pickerEl.hidden = true;
    document.body.classList.remove("picker-open");
    pickerActionKey = null;
  }

  function renderPicker() {
    if (pickerEl.hidden) return;
    const query = pickerSearch.value.trim().toLowerCase();
    const category = pickerCategory.value;
    const matches = catalog.sounds.filter((sound) => {
      if (category && sound.category !== category) return false;
      return !query || soundMatches(sound, query);
    });

    pickerCount.textContent = `${matches.length} of ${catalog.sounds.length} sounds`;
    pickerList.innerHTML = matches.length
      ? matches.map((sound) => renderPickerSound(sound)).join("")
      : '<div class="empty-results">No library sounds match that search.</div>';
  }

  function renderPickerSound(sound) {
    const selected = pickerActionKey && selections[pickerActionKey] === sound.id;
    const meta = [
      formatDuration(sound.duration),
      categoryLabel(sound),
      variantLabel(sound),
    ].filter(Boolean);
    return `
      <div class="picker-row ${selected ? "selected" : ""}">
        <button
          class="play-button"
          type="button"
          data-picker-play="${escapeHtml(sound.id)}"
          aria-label="Play ${escapeHtml(sound.name)}"
        >Play</button>
        <div>
          <div class="sound-main">
            <strong>${escapeHtml(sound.name)}</strong>
            <code>${escapeHtml(sound.id)}</code>
          </div>
          <p class="sound-description">${escapeHtml(sound.description)}</p>
          <div class="meta-line">${meta.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}</div>
        </div>
        <button
          class="choose-button ${selected ? "selected" : ""}"
          type="button"
          data-picker-choose="${escapeHtml(sound.id)}"
          aria-label="Use ${escapeHtml(sound.id)}"
        >${selected ? "Selected" : "Use"}</button>
      </div>`;
  }

  function playSound(sound, button) {
    const audio = new Audio(sound.file);
    audio.volume = volume;
    const playback = { audio, button, label: button?.textContent ?? "Play" };
    const finish = () => {
      const index = activePlayback.indexOf(playback);
      if (index >= 0) activePlayback.splice(index, 1);
      audio.pause();
      if (button) {
        button.classList.remove("playing");
        button.textContent = playback.label;
      }
    };
    playback.finish = finish;
    activePlayback.push(playback);

    audio.addEventListener("ended", finish, { once: true });
    audio.addEventListener("error", () => {
      finish();
      showMessage(`Could not load ${sound.id}.`, true);
    }, { once: true });

    if (button) {
      button.classList.add("playing");
      button.textContent = "Playing";
    }

    audio.play().catch((error) => {
      finish();
      showMessage(`Playback failed: ${error.message}`, true);
    });
  }

  function playSequence(sequenceKey) {
    const sequence = catalog.sequences.find((entry) => entry.key === sequenceKey);
    if (!sequence) return;
    stopAll();

    let delay = 0;
    const labels = [];
    for (const actionKey of sequence.steps) {
      const action = actionByKey.get(actionKey);
      if (!action) continue;
      const sound = selectedSound(action);
      if (!sound) continue;
      labels.push(sound.id);
      const timer = window.setTimeout(() => {
        sequenceTimers.delete(timer);
        playSound(sound);
      }, delay);
      sequenceTimers.add(timer);
      delay += Math.max(120, sound.duration * 820);
    }
    showMessage(`Playing ${sequence.title}: ${labels.join(" → ")}`);
  }

  function stopAll() {
    for (const timer of sequenceTimers) window.clearTimeout(timer);
    sequenceTimers.clear();
    for (const playback of [...activePlayback]) playback.finish();
  }

  function exportSelections() {
    return {
      version: 1,
      exportedFrom: "sound-demo.html",
      library: catalog.source,
      selections: Object.fromEntries(
        catalog.actions.map((action) => [action.key, selections[action.key] ?? null]),
      ),
    };
  }

  async function copyText(text) {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.append(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    if (!copied) throw new Error("copy failed");
  }

  function showMessage(text, isError = false) {
    window.clearTimeout(messageTimer);
    messageEl.textContent = text;
    messageEl.style.color = isError ? "var(--danger)" : "var(--success)";
    messageTimer = window.setTimeout(() => {
      messageEl.textContent = "";
    }, 4500);
  }
})();
