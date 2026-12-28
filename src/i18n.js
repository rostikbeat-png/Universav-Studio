"use strict";
// Translate only interface strings. Never run the dictionary over project data,
// form values, instrument IDs, user names, logs or rendered HTML.
let language = "uk";
try {
  if (localStorage.getItem("us.language") === "en") language = "en";
} catch {} // Private file browsing may disable storage.
document.documentElement.lang = language;
const tr = key => language === "en" && Object.hasOwn(english,key) ? english[key] : key;
const locale = () => language === "en" ? "en-GB" : "uk-UA";

// Keep option keys and indices stable while resolving their labels at read time.
function labels(source) {
  const result = Array.isArray(source) ? [] : {};
  for (const [key,value] of Object.entries(source))
    Object.defineProperty(result,key,{enumerable:true,get:()=>tr(value)});
  return result;
}
function languageControl() {
  const en = language === "en";
  const label = en ? "Switch to Ukrainian · Українська" : "Перейти на англійську · English";
  return { label, text: en ? "УКР" : "EN" };
}
function languageButton() {
  const { label, text } = languageControl();
  return `<button type="button" class="language" id="language" aria-label="${label}" title="${label}"
    onclick="toggleLanguage()">${text}</button>`;
}
function toggleLanguage() {
  language = language === "uk" ? "en" : "uk";
  document.documentElement.lang = language;
  try { localStorage.setItem("us.language",language); } catch {}
  if ($("access")) {
    // Refresh labels without replacing fields or restarting a pending request.
    document.querySelector("studio-sign-in").refresh();
    $("language").outerHTML = languageButton();
  } else {
    const search = $("projectSearch")?.value;
    render();
    if (search && $("projectSearch")) {
      $("projectSearch").value = search;
      filterHome(search);
    }
  }
  $("language").focus({preventScroll:true});
}
