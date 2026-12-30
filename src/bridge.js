// The only door between the legacy globals and web/ (React). Keep it small.
// Legacy code calls studioBridge.notify() after it changes something React shows.
const studioBridge = (() => {
  const listeners = new Set();
  let snapshot = null;
  const iconTemplates = new Map();
  const gridView = () => ({
    notes:current().notes, picked:editorSelection.picked, pitches:range(128).map(k => pitch(k)), start:rollA,
  });
  const read = () => ({ project: p, rev:documentStore.revision, sel:editorSelection.track, bar, tab, language, hosted, colors, analysisResult });
  return {
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    getSnapshot() { return (snapshot ??= read()); },
    notify() { snapshot = null; for (const fn of listeners) fn(); },
    // All project edits go through commit(): it gives undo, autosave and rollback on error.
    commit: (label, fn, keep) => commit(label, () => fn(p), keep),
    tr: key => tr(key),
    actions: {
      splitter: event => splitter(event),
      resetSplit() { split = .55; layoutPanels(); },
      moveClip: (event, i, j) => moveTimelineClip(event, i, j),
      clipAction: (i, j, at) => clipAction(i, j, at),
      dropSound(index, at, id) {
        const track = p.tracks[index];
        if (!Object.hasOwn(bank, id) || track.lock) return;
        focusTrack(index, at);
        insertSound(id, track.inst !== 'audio');
      },
      async timelineWave(note) {
        try { return wavePath(await clipBuf(note, p)); }
        catch { return null; }
      },
      timelineTracks: () => ({
        lanes:p.tracks.map(timelineLane), zoom, mode:clipMode, total:bars(p), bar, clipIndex:editorSelection.clip, recording:rec?.state === 'recording',
      }),
      focusLane: (index, at, clip) => focusTrack(index, at, clip),
      laneOptions: index => trackOptions(index),
      laneEffects(index, resetClip) {
        editorSelection.track = index;
        if (resetClip) editorSelection.clip = 0;
        masterEdit = false;
        resetPick();
        pane = 'fx';
        panelState = 'both';
        render('place');
      },
      adjustLane(index, field, value) {
        adjust(index, field, value);
        if ($('mix')) mixPanel();
      },
      armLane(index) {
        armedTrack = armedTrack === p.tracks[index] ? null : p.tracks[index];
        render('view');
      },
      timelineTools: () => ({
        browser:!!$('browser'), total:bars(p), time:timerLabel(projectSecs(p)), mode:clipMode,
        cycle:loopMode, range:customCycle?.join('–'), follow:autoFollow, zoom:Math.round(100 * zoom),
      }),
      clipMode(mode) { clipMode = clipMode === mode ? '' : mode; render('view'); },
      cycleDialog: () => cycleDialog(),
      journal: () => journal(),
      shareProject: () => sharing().catch(fail),
      regionTools: () => regionTools(),
      emptyRegion: () => emptyRegion(),
      editRegion: action => editRegion(action),
      editSections: () => editSections(),
      clipTools: () => clipTools(),
      toggleFollow: () => (autoFollow = !autoFollow),
      setCycle: mode => setCycle(mode),
      timelineZoom: factor => factor === 1 ? fitTimeline() : zoomTime(factor),
      expandTimeline: () => setPanel('top'),
      rulerView() {
        const active = secAt(p, bar);
        return {
          total:bars(p), bar, range:loop && loopMode === 'range' ? customCycle : null,
          sections:p.sections.map(z => ({
            start:z.start, bars:z.bars, label:z.title || sectionLabel(z), active:active === z, color:markers[z.id],
          })),
        };
      },
      addTrack: () => addTrack(),
      trackDialog() {
        const { name, lock } = p.tracks[dialogTrack];
        return { index:dialogTrack, name, locked:!!lock, removable:dialogTrack >= 7 };
      },
      setTrackName: (index, name) => setTrackName(index, name),
      cloneTrack: index => cloneTrack(index),
      lockTrack(index) { $("modal").close(); flip(index, 'lock'); },
      trackVst: index => vstPanel(index),
      shareDialog: () => ({ hosted, members:shareMembers }),
      shareWith: (action, email) => sharing(action, email).catch(fail),
      vstDialog: () => vstDialog(),
      renderVst: (plugin, kind) => renderVst(plugin, kind).catch(fail),
      arrangementReport: () => localDesk.report(),
      saveNotice: () => saveNotice,
      closeSaveNotice: () => showSaveNotice(null),
      clearTrack: (index, remove) => clearLane(index, remove),
      instruments: () => instruments,
      newTrack: (instrument, name) => newTrack(instrument, name),
      sectionsDialog: () => ({
        rows:p.sections.map(z => ({
          bars:(z.start + 1) + '–' + (z.start + z.bars), title:z.title || '', kind:z.plain ? 'plain' : z.id,
        })),
        kinds:{ plain:tr("Аранжування"), ...sectionNames },
      }),
      moveSection: index => moveSection(index),
      repeatSection: index => repeatSection(index),
      addSection: () => addSection(),
      fragmentDialog() {
        const z = secAt(p, bar);
        return {
          ranges:{ bar:tr("Такт ") + (bar + 1), section:sectionLabel(z) + " · " + (z.start + 1) + "–" + (z.start + z.bars) },
          range:scope === "bar" ? "bar" : "section",
          clipboard:clipboardNotes ? { name:clipboardNotes.name, bars:clipboardNotes.d / 16 } : null,
        };
      },
      playFragment(range) {
        const [a, b] = limits(p, range);
        $("modal").close();
        previewPart(p, a, b);
      },
      copyFragment: (range, cut) => copyFragment(range, cut),
      pasteFragment: () => pasteFragment(),
      loopRange: () => ({ from:customCycle?.[0] ?? bar + 1, to:customCycle?.[1] ?? Math.min(bar + 4, bars(p)), total:bars(p) }),
      setLoopRange: (from, to) => activateRange(from, to),
      projectNotes: () => String(documentStore.project.memo || ''),
      saveNotes(text) {
        $("modal").close();
        if (text !== documentStore.project.memo) commit('Notes', () => documentStore.project.memo = text);
      },
      rewindTo(index) { $("modal").close(); recall(index); },
      binDialog: () => ({
        hosted,
        rows:binRows.map(r => ({ name:r.x?.name || r.name, date:new Date(r.removed).toLocaleDateString(locale()) })),
      }),
      binAction: (index, purge) => binAction(binRows[index], purge).catch(fail),
      soundDialog() {
        const e = bank[dialogSound];
        return { id:e.id, credit:credit(e), own:e.id.startsWith("u") ? { tags:e.tags, note:e.n, bpm:e.bpm } : null };
      },
      tagSound: (id, tags, root, speed) => tagAsset(id, tags, root, speed).catch(fail),
      textBrief: () => veena(),
      copyBrief: area => copyPrompt(area),
      rollView: () => ({
        ...gridView(),
        fingerprint:[p.id, editorSelection.track, rollA, rollB].join('-'), end:rollB, height:noteH,
        small:smallScreen(), tone:ton(p), key:p.key, scale:scale[p.mode],
      }),
      drumView: () => ({
        ...gridView(),
        mapped:Object.keys(current().map).map(Number), colors,
      }),
      audition: n => audition(n).catch(fail),
      rollDown: (event, velocity) => rollDown(event, velocity),
      togglePad: (pitch, step, index, shift) => togglePad(pitch, step, index, shift),
      noteToolsView() {
        const picked = selection().length, focus = current().notes[editorSelection.note];
        return {
          drum:current().inst === 'drum', from:rollA / 16, to:rollB / 16, end:bars(p),
          count:visibleBarCount(), small:smallScreen(), snap, swing:p.swing,
          label:focus ? pitch(focus.n) : '', picked,
          force:focus ? Math.round(focus.v * 127) : velocity, length:focus?.d || duration,
        };
      },
      rollSpan(value) { spanBars = value; drawRoll(); },
      rollSnap(value) { snap = value; },
      quantize: () => quantize(),
      setSwing: value => commitNotes(tr('Свінг'), () => p.swing = value),
      setForce: value => setForce(value),
      setLength: value => setLength(value),
      noteSettings: () => noteSettings(),
      noteSettingsView: () => ({
        note:current().notes[editorSelection.note], pitches:range(128).map(k => pitch(k)), end:bars(p) * 16,
      }),
      applyNote: () => applyNote(),
      editNotes(mode, close) {
        if (close) $('modal').close();
        editPick(mode === 'copy' ? 'copy' : undefined);
      },
      audioView() {
        const t = current(), n = t.notes[editorSelection.clip], clip = bank[n?.src] ? n : null;
        return {
          recording:rec?.state === 'recording', latency, index:editorSelection.clip, clip, takes:t.takes.length,
          clips:clip ? t.notes.map(a => soundName(bank[a.src]) + tr(" · такт ") + (1 + Math.floor(a.s / 16))) : [],
          fadeIn:num(n?.fadeIn, 0, 30, .003), fadeOut:num(n?.fadeOut, 0, 30, .006),
        };
      },
      selectClip: index => focusTrack(editorSelection.track, Math.floor(current().notes[index].s / 16), index),
      layerMenu: () => layerMenu(),
      processLayers: (mode, progress) => processLayers(mode, progress).catch(fail),
      previewClip: () => clipBuf(current().notes[editorSelection.clip], p).then(preview).catch(fail),
      clipEdit(key, value) {
        if (key === 's') value = num(value, 0, bars(p)*16-1);
        if (key === 'd') value = num(value, .1, 1024);
        clipEdit(key, value);
      },
      syncClip: () => syncClip(),
      removeClip() {
        if (guard()) commit(tr('Кліп'), () => {
          current().notes.splice(editorSelection.clip, 1);
          editorSelection.clip = 0;
        });
      },
      selectTake(index) {
        if (guard()) commit(tr('Вибір дубля'), () => current().notes[editorSelection.clip] = copy(current().takes[index]));
      },
      vocalTool: correct => vocalTool(correct).catch(fail),
      sliceAudio: count => sliceAudio(count).catch(fail),
      slicesView: () => ({ count:slices.length - 1, order:sliceOrder }),
      hitPad: index => hitPad(index).catch(fail),
      splitAt(time) {
        if (time > 0 && time < slices.at(-1)) {
          slices = uniq([...slices, time]).sort((a,b) => a-b);
          sliceOrder = [];
          pads();
        }
      },
      clearSlices() { sliceOrder = []; pads(); },
      arrangeSlices: () => arrangeSlices(),
      effectsView() {
        const t = current(), z = secAt(p, bar);
        return {
          track:masterEdit ? null : t, name:t.name, section:sectionLabel(z), start:z.start,
          rack:channel().rack, names:fxnames, kitNames, waveforms,
          instruments:t.kind === 0 || t.kind === 5 ? { drum:instruments.drum }
            : { synth:instruments.synth, fm:instruments.fm, sample:instruments.sample },
          sampleName:t.inst === 'sample' ? soundName(bank[t.sample]) : '',
        };
      },
      fxChannel(master) { masterEdit = master; editor(); },
      fxPreset: index => fxPreset(index),
      setInstrument(key, value) {
        fxChange(t => {
          t[key] = value;
          if (t.inst === 'sample') t.sample ??= pool('Піаніно')[0].id;
        });
      },
      chooseKit(index) {
        fxChange(t => {
          t.map = kit(index);
          t.mix = [.24,.34,.65,.94,.67,.32][index];
          p.kit = index;
        });
      },
      renameTrack() {
        if (!guard()) return;
        const name = prompt(tr('Назва'), current().name);
        if (name) commit(tr('Назва доріжки'), () => current().name = name.slice(0,60));
      },
      instrumentParam: (key, value) => fxChange(t => t[key] = value),
      sectionVolume: (start, value) => fxChange(t => t.auto[start] = value),
      toggleEffect: index => fxChange(t => t.rack[index].on = !t.rack[index].on),
      moveEffect: (index, direction) => fxMove(index, direction),
      effectValue(index, value, band) {
        fxChange(t => {
          const effect = t.rack[index];
          if (band === undefined) effect.v = value;
          else {
            effect.gains ??= Array(8).fill(0);
            effect.gains[band] = value;
          }
        });
      },
      addEffect(id) {
        if (Object.hasOwn(fxnames, id))
          fxChange(t => t.rack.push(id === 'limit' ? limiter() : fx(id, id === 'eq' ? 2 : .28)));
      },
      limiterView: () => limiterCompare.view(),
      listenLimiter: key => limiterCompare.listen(key),
      stopLimiter: () => limiterCompare.stop(),
      chooseLimiter: smooth => limiterCompare.choose(smooth),
      compareLimiter: index => limiterCompare.open(index),
      showVst: () => vstPanel(editorSelection.track),
      editorView() {
        const { inst, kind, name } = current();
        return { pane, name, icon:icons[kind], inst, expanded:panelState === 'bottom' };
      },
      openPane(key) { pane = key; editor(); },
      trackOptions: () => trackOptions(),
      expandEditor: () => setPanel('bottom'),
      lyricsView() {
        const start = secAt(p, bar).start;
        return {
          start, words:p.lyrics[start] ?? "",
          sections:p.sections.map(s => ({start:s.start, label:sectionLabel(s) + " · " + (s.start + 1)})),
        };
      },
      editorBar: index => goBar(index),
      hookIdea: () => hookIdea(),
      transportView: () => ({
        bpm: +p.bpm.toFixed(2), tone: p.key + "-" + p.mode,
        tones: toneOptions(), producerVisible: (side && !compact()) || mobileOpen,
      }),
      changeTempo: value => tempo(value),
      changeTone(value) {
        if (!Object.hasOwn(toneOptions(), value)) return;
        const [key, mode] = value.split("-");
        commit(tr("Транспозиція"), () => transpose(p, +key, mode));
      },
      showMixer: () => showMixer(),
      rewind: () => goBar(0),
      togglePlay: () => togglePlay(),
      stopTransport() {
        if (rec?.state === "recording") record().catch(fail);
        stop();
      },
      recordTake: () => record().catch(fail),
      toggleLoop: () => toggleLoop(),
      toggleMetronome() { metro = !metro; transportUI(); },
      projectIdentity: () => ({ name:p.name, saveState }),
      renameProject: () => rename(),
      closeRename: () => $("modal").close(),
      undo: () => recall(),
      redo: () => recall(0,true),
      headerView: () => ({ tab, hosted, language: languageControl() }),
      navigate: page => navTo(page),
      toggleLanguage: () => toggleLanguage(),
      help: () => helpPanel(),
      openExport: () => exportsPanel(),
      toggleProducer: () => producerToggle(),
      producerPanel: () => ({
        remote:coProducer.mixer() && !coProducer.local(), hosted, body:coProducer.body(),
        track:editorSelection.track + 1, name:current().name, bar:bar + 1, bars:bars(p), tone:ton(p), bpm:p.bpm,
      }),
      swapSides() { leftProducer = !leftProducer; render(); },
      openHistory: () => timelineHistory(),
      localProducer: () => localProducerView(),
      askProducer: text => ask(text),
      varyBeat: kind => dimension(kind),
      listenLocal: after => after ? previewPart(proposal.x, proposal.a, proposal.b) : previewPart(p, proposal.a, proposal.b),
      acceptLocal: () => approve().catch(fail),
      rejectLocal() { stop(); proposal = null; drawProducer(); },
      undoReport() { recall(); message = ""; drawProducer(); },
      hideReport() { message = ""; drawProducer(); },
      setDna: (index, value) => commit(tr("ДНК"), () => p.dna[index] = value, true),
      draftTask(value) { draft = value; },
      producerScope(value) { scope = value; proposal = null; drawProducer(); },
      openBrief: () => promptPanel(),
      planView: () => coProducer.planView(),
      listenPlan: after => coProducer.listen(after),
      stopPlan: () => stop(),
      approvePlan: () => coProducer.approvePlan().catch(fail),
      rejectPlan: () => coProducer.rejectPlan(),
      openCreated: () => coProducer.openCreated(),
      beatView: () => producerBeat.view(),
      startBeat: data => producerBeat.start(data)?.catch(fail),
      listenBeat: (from, rules) => producerBeat.listen(from, rules),
      pauseBeat: () => producerBeat.pause(),
      continueBeat: () => producerBeat.go()?.catch(fail),
      rewriteBeat: step => producerBeat.again(step)?.catch(fail),
      fillBeat: () => producerBeat.fill(),
      saveBeat: () => producerBeat.save().catch(fail),
      rejectBeat: () => producerBeat.reject(),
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
      finderView: () => producerSounds.actions.finderView(),
      draftSound: text => producerSounds.actions.draftSound(text),
      findSounds: text => producerSounds.actions.findSounds(text),
      hearFound: id => producerSounds.actions.hearFound(id),
      addFound: (id, keys) => producerSounds.actions.addFound(id, keys),
      searchOnlineFound: () => producerSounds.actions.searchOnlineFound(),
      clipView: () => producerSounds.actions.clipView(),
      chooseClip: value => producerSounds.actions.chooseClip(value),
      chooseInstrument: key => producerSounds.actions.chooseInstrument(key),
      prepareInstrument: () => producerSounds.actions.prepareInstrument(),
      hearInstrument: () => producerSounds.actions.hearInstrument(),
      applyInstrument: () => producerSounds.actions.applyInstrument(),
      rejectInstrument: () => producerSounds.actions.rejectInstrument(),
      sliceClip: () => producerSounds.actions.sliceClip(),
      levelsView: () => producerSounds.actions.levelsView(),
      measureLevels: scope => producerSounds.actions.measureLevels(scope),
      producerTask: creation => coProducer.setTask(creation),
      producerTools: () => coProducer.showStudio(),
      producerParts: () => coProducer.showParts(),
      partsView: () => producerParts.view(),
      editPart: (field, value) => producerParts.edit(field, value),
      partPlace: (from, to) => producerParts.setPlace(from, to),
      partEngine: id => producerParts.chooseEngine(id),
      requestParts: data => producerParts.request(data).catch(fail),
      listenPart: index => producerParts.listen(index),
      choosePart: index => producerParts.choose(index).catch(fail),
      rejectParts: () => producerParts.reject(),
      nextPart: () => producerParts.next(),
      songStep: action => producerParts.songStep(action),
      talkPlace: id => coProducer.talkPlace(id),
      forgetTalk: () => coProducer.forgetTalk(),
      takeStep: id => coProducer.takeStep(id),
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
      projectHistory: () => ({ name: p.name, log: p.log.join("\n"), labels: editHistory.past.map(h => h.label) }),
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
      hasEditor: () => documentStore.active,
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
        editorSelection.track = index;
        resetPick();
        editorSelection.clip = 0;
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
      masteringControls: () => mastering.controls(),
      masterTarget: target => mastering.setTarget(target),
      masterEngine: engine => mastering.setEngine(engine),
      runMastering: () => mastering.run().catch(fail),
      cancelMastering() { mastering.cancel(); mastering.paint(); },
      toggleMastering: () => mastering.toggle(),
      masteringReport: () => mastering.report(),
      refineMastering: tone => mastering.refine(tone).catch(fail),
      auditionMastering: after => mastering.audition(after),
      stopMastering: () => mastering.stop(),
      applyMastering: tone => mastering.apply(tone),
      effects(index) {
        masterEdit = index < 0;
        if (!masterEdit) {
          editorSelection.track = index;
          resetPick();
        }
        pane = 'fx';
        render('place');
      },
      mountIcon(element, name, size) {
        size ??= name === 'mix' ? 16 : 18;
        const key = name + ' ' + size;
        let template = iconTemplates.get(key);
        if (!template) {
          template = document.createElement('template');
          template.innerHTML = icon(name, size);
          iconTemplates.set(key, template);
        }
        element.replaceChildren(template.content.cloneNode(true));
      },
      renderFile: (index, test) => renderFile(index, test).catch(fail),
      stems: () => stems().catch(fail),
      midi(index = -1) {
        const project=documentStore.project;
        const name = index < 0 ? project.name : project.tracks[index].name;
        download(name + ".mid", midi(project, index), "audio/midi");
      },
      projectFile: () => download(documentStore.project.name + ".json", projectFile(documentStore.project), "application/json"),
      credits: () => credits(documentStore.project),
      saveCredits: () => download("Credits.txt", credits(p), "text/plain"),
    },
  };
})();
window.studioBridge = studioBridge;
