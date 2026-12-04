// Runs in <head> before the app loads.

// One-time move of browser storage written before the Homebox -> Homecrate
// rename ("homebox/…" and "homebox:…" keys), so preferences survive it.
// TODO: remove once old installs have had time to upgrade.
try {
  const legacyKeys = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && (key.startsWith("homebox/") || key.startsWith("homebox:"))) legacyKeys.push(key);
  }
  for (const key of legacyKeys) {
    const next = "homecrate" + key.slice("homebox".length);
    if (localStorage.getItem(next) === null) localStorage.setItem(next, localStorage.getItem(key));
    localStorage.removeItem(key);
  }
} catch (e) {
  console.error("Failed to migrate legacy storage", e);
}

try {
  console.log("Setting theme");
  const theme = JSON.parse(localStorage.getItem("homecrate/preferences/location")).theme;
  if (theme) {
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.classList.add("theme-" + theme);
  }
} catch (e) {
  console.error("Failed to set theme", e);
}
