const FORMAT = "sprachhero-device-backup";
const LIMIT = 16 * 1024 * 1024;
const KNOWN_KEY = /^(?:sprachhero_(?:users|current_user|global_v7|progress_v7|xp_history_v7|story_progress_v2|achievements_v2|story_speed_v1|story_streak_v1|last_story_v1|words_(?:cache_)?(?:en|fr|es|it|la|pt|ru))|quests_.+|learn_state_.+|learn_speech_rate|(?:learn|trainer)Filter(?:Class|Unit|Sub))$/;
const RAW_KEY = /^(?:sprachhero_current_user|(?:learn|trainer)Filter(?:Class|Unit|Sub))$/;

export function exportDeviceBackup(storage) {
  const entries = Object.create(null);
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (KNOWN_KEY.test(key)) entries[key] = storage.getItem(key);
  }
  return { format: FORMAT, version: 1, entries };
}

export function importDeviceBackup(storage, backup) {
  const entries = backup?.entries;
  if (backup?.format !== FORMAT || backup.version !== 1 || !entries ||
      typeof entries !== "object" || Array.isArray(entries)) {
    throw new Error("Diese Datei ist keine SprachHero-Gesamtsicherung.");
  }

  const newEntries = [];
  for (const [key, value] of Object.entries(entries)) {
    if (!KNOWN_KEY.test(key) || typeof value !== "string") {
      throw new Error("Die Datei enthält ungültige SprachHero-Daten.");
    }
    if (!RAW_KEY.test(key)) {
      try {
        JSON.parse(value, (property, data) => {
          if (property === "__proto__") throw new Error();
          return data;
        });
      } catch {
        throw new Error("Die Datei enthält ungültige SprachHero-Daten.");
      }
    }
    const existing = storage.getItem(key);
    if (existing !== null && existing !== value) {
      throw new Error("Hier sind bereits andere SprachHero-Daten gespeichert. Verwende für die Wiederherstellung ein frisches Browserprofil.");
    }
    if (existing === null) newEntries.push([key, value]);
  }

  const written = [];
  try {
    for (const [key, value] of newEntries) {
      storage.setItem(key, value);
      written.push(key);
    }
  } catch {
    for (const key of written) storage.removeItem(key);
    throw new Error("Die Sicherung konnte nicht gespeichert werden. Prüfe den verfügbaren Browserspeicher.");
  }
}

export function createDeviceBackupPanel() {
  const panel = document.createElement("details");
  panel.className = "profile-backup-panel";
  panel.innerHTML = `
    <summary>Gesamtsicherung und Gerätewechsel</summary>
    <p>Alle lokalen Profile, Lernstände und Einstellungen als Datei übertragen.</p>
    <div class="profile-backup-actions">
      <button type="button" class="secondary-btn" data-export>Gesamtsicherung herunterladen</button>
      <button type="button" class="secondary-btn" data-import>Gesamtsicherung einspielen</button>
    </div>
    <input type="file" accept="application/json,.json" hidden>
    <p role="status"></p>`;
  const status = panel.querySelector("[role=status]");
  const input = panel.querySelector("input");
  panel.querySelector("[data-export]").onclick = () => {
    const backup = exportDeviceBackup(localStorage);
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `sprachhero-gesamtsicherung-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  panel.querySelector("[data-import]").onclick = () => input.click();
  input.onchange = async () => {
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    try {
      if (file.size > LIMIT) throw new Error("Die Sicherungsdatei ist zu groß.");
      const backup = JSON.parse(await file.text());
      if (!confirm("Spiele nur eine eigene Gesamtsicherung aus vertrauenswürdiger Quelle ein. Möchtest du fortfahren?")) return;
      importDeviceBackup(localStorage, backup);
      location.reload();
    } catch (error) {
      status.textContent = error instanceof SyntaxError ? "Die Datei ist keine gültige JSON-Sicherung." : error.message;
    }
  };
  return panel;
}
