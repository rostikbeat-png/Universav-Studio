// The only door between the legacy globals and web/ (React). Keep it small.
// Legacy code calls studioBridge.notify() after it changes something React shows.
const studioBridge = (() => {
  const listeners = new Set();
  let snapshot = null;
  const read = () => ({ project: p, rev, sel, bar, tab, language, hosted, colors, analysisResult });
  return {
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    getSnapshot() { return (snapshot ??= read()); },
    notify() { snapshot = null; for (const fn of listeners) fn(); },
    // All project edits go through commit(): it gives undo, autosave and rollback on error.
    commit: (label, fn, keep) => commit(label, () => fn(p), keep),
    tr: key => tr(key),
    actions: {
      planView: () => coProducer.planView(),
      listenPlan: after => coProducer.listen(after),
      stopPlan: () => stop(),
      approvePlan: () => coProducer.approvePlan().catch(fail),
      rejectPlan: () => coProducer.rejectPlan(),
      openCreated: () => coProducer.openCreated(),
      producerForm: () => coProducer.producerForm(),
      editBrief: (field, value) => coProducer.editBrief(field, value),
      requestPlan: data => coProducer.request(data).catch(fail),
      arrangementRules: () => coProducer.select(""),
      toolsView: () => coProducer.toolsView(),
      chooseTool: id => coProducer.chooseStudio(id),
      editTool: (id, value) => coProducer.editTool(id, value),
      requestTool: data => coProducer.studioRequest(data).catch(fail),
      applyTool: () => coProducer.studioApply().catch(fail),
      rejectTool: () => coProducer.rejectTool(),
      engineView: command => coProducer.engineView(command),
      producerTask: creation => coProducer.setTask(creation),
      producerTools: () => coProducer.showStudio(),
      producerModel: model => coProducer.selectModel(model),
      commandEngine: model => coProducer.chooseStudioEngine(model),
      accountView: () => localDesk.accountView(),
      logout: () => localDesk.logout().catch(fail),
      rescueProject: (id, discard) => localDesk.rescue(id, discard),
      creditsView: () => localDesk.credits(),
      storageView: () => localDesk.storage(),
      analyzeArrangement: () => localDesk.analyze().catch(fail),
      authView: () => localDesk.authView(),
      authMode: register => localDesk.auth(register),
      signIn: values => localDesk.signIn(values),
      googleEnabled: async () => !!(await localDesk.api("auth/providers")).google,
      googleSignIn: async () => (await localDesk.api("auth/google/start", "POST", {})).url,
      projectHistory: () => ({ name: p.name, log: p.log.join("\n"), labels: history.map(h => h.label) }),
      saveProject() {
        save();
        localDesk.flush().catch(fail);
      },
      snapshot: () => snapshot(),
      duplicate: () => duplicate(),
      restoreHistory: index => recall(index),
      projectCards: () => ({ compact: compactCards, rows: shelfRows.map(shelfMap) }),
      newProject: () => blank(),
      projectAction: (index, action) => shelfDo(index, action).catch(fail),
      homeFilters: () => ({ search: shelfSearch, sort: shelfSort }),
      searchProjects: value => filterHome(value),
      sortProjects(value) {
        shelfSort = value;
        filterHome(shelfSearch);
      },
      switchProjectView() {
        compactCards = !compactCards;
        $("shelf").classList.toggle("list", compactCards);
      },
      refreshProjects: () => localDesk.refresh().catch(fail),
      hasEditor: () => editorSession,
      returnToEditor: () => navTo("studio"),
      openStems: () => openStems(),
      stopPreview() { stop(); stopSound(); },
      showBin: () => showBin().catch(fail),
      importFiles: () => $('files').click(),
      openLibrary: () => navTo('library'),
      toggleBrowser: () => toggleBrowser(),
      browserSounds: () => browserSounds(),
      browseSounds(page, field, value) {
        if (field === 'search') soundFilter = value;
        if (field === 'group') soundGroup = value;
        soundPage = page;
        document.querySelector('studio-browser-sounds').refresh();
        $("sounds").scrollTop = 0;
      },
      useInstrument: key => useInstrument(key),
      insertSound: (id, keys) => insertSound(id, keys),
      soundMode: () => soundMode,
      setSoundMode: mode => setSoundMode(mode),
      onlineView: () => onlineView(),
      selectSource: source => selectOnlineSource(source),
      onlineDraft(value) { onlineState().draft = value; },
      quickSearch: query => quickOnlineSearch(query),
      searchOnline: page => searchOnlineSounds(page ?? 1, page == null),
      previewOnline: index => previewOnlineSound(index),
      importOnline: (index, keys) => importOnlineSound(index, keys),
      soundResults: () => soundResults,
      soundPage: index => results(index),
      hearSound: id => hearSound(id).catch(fail),
      favorite: id => favorite(id),
      place: id => place(id).catch(fail),
      assign: id => assign(id),
      info: id => info(id),
      soundFilters: () => ({ query, cat, filterKey, filterTempo, favOnly, loopMood, categories: [...categories, "Власні"], keys }),
      filterSounds(field, value) {
        if (field === 'cat') {
          cat = value;
          loopMood = '';
          page = 0;
          return library();
        }
        if (field === 'query') query = value;
        if (field === 'filterKey') filterKey = value;
        if (field === 'filterTempo') filterTempo = value;
        results(0);
      },
      toggleFavorites() { favOnly = !favOnly; library(); },
      selectMood: index => selectMood(index ?? loopMood),
      soundTarget(index) {
        sel = index;
        resetPick();
        clipIndex = 0;
        masterEdit = false;
        studioBridge.notify();
      },
      stopSound: () => stopSound(),
      analyzeFile: input => analyzeFile(input).catch(fail),
      tonality: result => ton(result),
      applyReference(result) {
        commit(tr("Референс"), () => {
          p.bpm = result.bpm;
          transpose(p, result.key, result.mode);
        });
      },
      adjust: (index, field, value) => adjust(index, field, value),
      flip: (index, field) => flip(index, field),
      decibels: value => dbText(value),
      mastering: () => mastering.open(),
      effects(index) {
        masterEdit = index < 0;
        if (!masterEdit) {
          sel = index;
          resetPick();
        }
        pane = 'fx';
        render();
      },
      mountIcon(element, name, size) {
        const template = document.createElement('template');
        template.innerHTML = icon(name, size ?? (name === 'mix' ? 16 : 18));
        element.replaceChildren(template.content);
      },
      renderFile: (index, test) => renderFile(index, test).catch(fail),
      stems: () => stems().catch(fail),
      midi(index = -1) {
        const name = index < 0 ? p.name : p.tracks[index].name;
        download(name + ".mid", midi(p, index), "audio/midi");
      },
      projectFile: () => download(p.name + ".json", projectFile(p), "application/json"),
      credits: () => credits(p),
      saveCredits: () => download("Credits.txt", credits(p), "text/plain"),
    },
  };
})();
window.studioBridge = studioBridge;
