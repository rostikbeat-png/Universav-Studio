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
function languageButton() {
  const en = language === "en";
  const label = en ? "Switch to Ukrainian · Українська" : "Перейти на англійську · English";
  return `<button type="button" class="language" id="language" aria-label="${label}" title="${label}"
    onclick="toggleLanguage()">${en ? "УКР" : "EN"}</button>`;
}
function toggleLanguage() {
  language = language === "uk" ? "en" : "uk";
  document.documentElement.lang = language;
  try { localStorage.setItem("us.language",language); } catch {}
  if ($("access")) {
    // Keep the live form and any provider request intact. These elements have
    // only fixed labels or server status messages as their first text node.
    for (const el of document.querySelectorAll(".gate h1,.gate label,.gate small,.gate button:not(.language),#authError")) {
      const text = el.firstChild;
      if (text?.nodeType !== Node.TEXT_NODE) continue;
      text.data = language === "en" ? tr(text.data) :
        Object.keys(english).find(key=>english[key]===text.data) ?? text.data;
    }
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
