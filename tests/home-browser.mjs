import assert from 'node:assert/strict';

const checker = E => async (expression, expected, message) => assert.deepEqual(await E(expression), expected, message ?? expression);
const helpers = `window.field=(id,name,value)=>{const e=$(id).elements[name],set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
    set.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}))};
  window.enter=(email,password,name)=>{field('access','email',email);field('access','password',password);if(name)field('access','name',name);$('access').requestSubmit()};
  window.section=id=>document.querySelector('[data-tab='+id+']').click();`;
const card = "document.querySelector('.hm-card[data-id]')";
const cyrillic = text => /[А-Яа-яІіЇїЄєҐґ]/.test(text);

// The page of a visitor: what the studio is, the form, the drawing, both languages.
export async function checkStartPage(E, wait, size) {
  const is = checker(E);
  await is("[document.querySelector('.hm-pitch h1').textContent,document.querySelectorAll('.hm-pitch li').length,document.querySelectorAll('.hm-parts h2').length]",
    ['Музична студія у браузері', 4, 4]);
  await is("[document.querySelector('.hm-studio').getAttribute('role'),document.querySelector('.hm-studio').getAttribute('aria-label').length>20]", ['img', true]);
  await is("[...document.querySelectorAll('.hm-start a')].map(a=>a.getAttribute('href'))", ['/offline', '/offline#wish-0', '/offline#wish-1', '/offline#wish-2', '/offline#wish-3', '/offline#beat'], 'no links to pages that do not exist');
  // The picture plays before the sign-in: the sounds are in the page itself.
  await E("$('demoPlay').click()");
  await wait("playing && live && document.querySelectorAll('.hm-studio [data-now]').length>1");
  await E("$('demoPlay').click()");
  await is("[playing,document.querySelectorAll('.hm-studio [data-now]').length]", [false, 0]);
  await is("[language,$('language').textContent,$('language').title]", ['uk', 'EN', 'Перейти на англійську · English']);
  await E("$('access').elements.email.value='typed@studio.invalid';$('language').focus();$('language').click()");
  await is("[language,$('language').textContent,document.activeElement===$('language'),$('access').elements.email.value]",
    ['en', 'УКР', true, 'typed@studio.invalid'], 'the language changes without losing the form or the focus');
  const english = await E("document.querySelector('.hm-start main').innerText+[...document.querySelectorAll('.hm-studio text')].map(e=>e.textContent)");
  assert.ok(!cyrillic(english), 'English start page: ' + english);
  await E("$('language').click();$('access').elements.email.value='';$('begin').click()");
  await is("[!!$('access').elements.name,document.activeElement===$('access').elements.name]", [true, true], 'the button leads to the form of a new profile');
  await E("$('mode').click();localDesk.wish()");
  for (const width of [360, 768, 1440]) {
    await size(width, 800);
    await is("document.querySelector('.hm-start').scrollWidth<=document.querySelector('.hm-start').clientWidth", true, 'start page at ' + width);
  }
  await size(1440, 950);
  console.log('PASS start page in both languages, three widths');
}

// Two new people: templates, a shared project, the account and its removal. Starts signed in, ends on the start page.
export async function checkPeople(E, send, wait, size) {
  const is = checker(E), secret = 'secret-of-the-song', next = 'another-secret-here';
  const signOut = async () => {
    await E("navTo('projects');$('account').click()");
    await wait("$('logout')");
    await E("$('logout').click()");
    await wait("window.$ && $('access') && !$('modal').open");
    await E(helpers);
  };
  const signIn = async (email, password = secret) => {
    await E(`enter('${email}','${password}')`);
    await wait("$('newLocal')");
  };
  await signOut();
  await E(`fetch('/api/register',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name:'Ben <i>',email:'ben@studio.invalid',password:'${secret}'})}).then(r=>r.status)`);

  // A new visitor asked for a project, so the templates open after the registration.
  await E(`$('begin').click();enter('ann@studio.invalid','${secret}','Ann')`);
  await wait("$('modal').open && document.querySelector('[data-template=house]')");
  await is("[...document.querySelectorAll('[data-template]')].map(b=>b.dataset.template)", ['hiphop', 'trap', 'lofi', 'house', 'ambient', 'song', 'producer', 'blank']);
  await E("window.drawn=studio.actions.templatesView().find(t=>t.id==='house').lanes.join();document.querySelector('[data-template=house]').click()");
  await wait("$('arr')");
  await is("[p.name,p.tracks.some(t=>t.notes.length>0)]", ['House трек', true], 'a template is a real project');
  await E('localDesk.flush()');
  await E("navTo('projects')");
  await wait("projectCard(localDesk.rows()[0]).lanes.join()===drawn"); // the project is the one that was shown
  await E("$('templates').click()");
  await E("document.querySelector('[data-template=song]').click()");
  await wait("$('arr') && p.name==='Пісня з вокалом'");
  await is("[p.sections.map(z=>z.id).join(''),bars(p),p.tracks.every(t=>!t.notes.length),p.bpm]", ['ivhvhbhf', 52, true, 96]);
  await E("localDesk.flush();navTo('projects');$('templates').click()");
  await E("document.querySelector('[data-template=song]').click()");
  await wait("$('arr') && p.name==='Пісня з вокалом 2'");
  await E("localDesk.flush()");

  // The menu of a card: keyboard, rename, copy, search
  await E("navTo('projects')");
  await wait("document.querySelectorAll('.hm-card[data-id]').length===3");
  await E("$('projectSearch').value='house';$('projectSearch').dispatchEvent(new Event('input',{bubbles:true}))");
  await is("[...document.querySelectorAll('.hm-open .hm-name')].map(e=>e.textContent)", ['House трек']);
  await E("window.house=" + card + ".dataset.id;document.querySelector('.hm-more').focus();document.querySelector('.hm-more').click()");
  await wait("document.activeElement?.dataset.do==='open'");
  const key = async name => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: name, code: name, windowsVirtualKeyCode: { ArrowDown: 40, ArrowUp: 38, Escape: 27, Enter: 13 }[name], ...(name === 'Enter' && type === 'keyDown' && { text: '\r' }) }); };
  await key('ArrowUp');
  await is('document.activeElement.dataset.do', 'trash', 'the arrows go around');
  await key('Escape');
  await wait("!document.querySelector('.hm-menu:popover-open')");
  await is("document.activeElement===document.querySelector('.hm-more')", true, 'the focus returns to the button');
  await E("document.querySelector('.hm-more').focus();document.querySelector('.hm-more').click()");
  await wait("document.activeElement?.dataset.do==='open'");
  for (const id of ['preview', 'rename']) { await key('ArrowDown'); await is('document.activeElement.dataset.do', id); }
  await key('Enter');
  await wait("$('listedName')");
  await is("[$('listedName').value,$('listedName').selectionEnd]", ['House трек', 10]);
  await E("$('listedName').value=' House <b> ';$('listedName').form.requestSubmit()");
  await wait("!$('modal').open && document.querySelector('.hm-open .hm-name').textContent==='House <b>'");
  await E("$('projectSearch').value='';$('projectSearch').dispatchEvent(new Event('input',{bubbles:true}))");

  // Access: Ben may listen
  await E('studio.actions.openShare(house)');
  await wait("$('memberEmail')");
  await E("$('memberEmail').value='ben@studio.invalid';$('memberEmail').form.requestSubmit()");
  await wait("$('modal').querySelector('[data-member] select')");
  await is("[$('modal').querySelector('[data-member] b').innerHTML,$('modal').querySelector('[data-member] select').value,$('memberEmail').value]", ['Ben &lt;i&gt;', 'listener', '']);
  await E("$('modal').close()");
  await wait("document.querySelector('.hm-card[data-id=\"'+house+'\"] .hm-state')?.textContent.includes('Доступ має людей: 1')");
  const house = await E('house');
  await signOut();
  await signIn('ben@studio.invalid');
  await is("document.querySelectorAll('.hm-card[data-id]').length", 0, 'projects of others have their own section');
  await E("document.querySelector('[data-section=shared]').click()");
  await wait(card);
  await is(card + ".querySelector('.hm-state').textContent", 'Ann · Слухач');
  await E("document.querySelector('.hm-open').click()");
  await wait("$('arr') && $('listenOnly')");
  await is("[$('save').textContent,localDesk.readOnly()]", ['Лише для слухання', true]);
  await is("(()=>{const before=JSON.stringify(p);commit('No',()=>p.bpm=99);return [before!==JSON.stringify(p),editHistory.past.length,$('toast').textContent.includes('лише для слухання')]})()", [false, 0, true], 'the page changes nothing');
  assert.deepEqual(await E(`(async()=>{const {project,version}=await localDesk.api('projects/${house}'),out=[];
    for(const [path,method,body] of [['projects/${house}','PUT',{project,version}],['projects/${house}','PATCH',{name:'Mine',version}],['projects/${house}','DELETE',{version}],
      ['library/members','POST',{id:'${house}'}],['library/invite','POST',{id:'${house}',email:'ben@studio.invalid',role:'editor'}]])
      out.push(await localDesk.api(path,method,body).then(()=>200,e=>e.status));return out})()`).then(list => list.every(status => status === 403 || status === 404)), true, 'the server refuses every change');
  await E('sharing()');
  await wait("$('modal').innerText.includes('Ви слухач')");
  await is("[$('modal').innerText.includes('Ann'),!!$('memberEmail')]", [true, false]);
  await E("$('modal').close();$('listenOnly').querySelector('button').click()");
  await wait("$('arr') && !$('listenOnly')");
  await is("[p.name,localDesk.readOnly()]", ['House <b> · Копія', false], 'a copy belongs to the listener');
  await E("commit('Yes',()=>p.bpm=99);localDesk.flush()");
  await is('p.bpm', 99);
  await E(`window.confirm=()=>true;studio.actions.leaveProject('${house}')`);
  await wait("localDesk.rows().every(r=>!r.shared)");
  await signOut();
  // On the public site a wish waits for the sign-in. A model may read it there, so the user sends it.
  await E(`studio.actions.signInFor('wish-1');enter('ben@studio.invalid','${secret}')`);
  await wait("$('arr') && $('chatInput')?.value==='Темний треп у ре мінорі на 16 тактів'");
  await is("[document.activeElement===$('chatInput'),document.querySelectorAll('.pc-user').length,p.tracks.every(t=>!t.notes.length),sessionStorage.length]", [true, 0, true, 0]);
  await signOut();

  // The account of Ann
  await signIn('ann@studio.invalid');
  await E("$('account').click()");
  await wait("$('modal').open");
  await E("const f=$('modal').querySelector('form');f.elements.name.value='Анна';f.requestSubmit()");
  await wait("$('account').textContent.includes('Анна')");
  await E("section('safety')");
  await wait("$('changePassword')");
  const change = (old, a, b) => E(`(()=>{const f=$('changePassword').elements;f.old.value='${old}';f.password.value='${a}';f.again.value='${b}';$('changePassword').requestSubmit()})()`);
  await change(secret, next, next + 'x');
  await wait("$('changePassword').querySelector('.ac-error').textContent.includes('не збігаються')");
  await change('wrong-password-1', next, next);
  await wait("$('changePassword').querySelector('.ac-error').textContent==='Невірний пароль'");
  await change(secret, next, next);
  await wait("$('changePassword').innerText.includes('Пароль змінено')");
  await is("[$('modal').querySelectorAll('.ac-now').length,$('endSessions').disabled]", [1, true]);
  await E("section('data')");
  await wait("$('exportAll')");
  await E("window.zips=[];window.realDownload=download;download=(...a)=>zips.push(a);$('exportAll').click()");
  await wait('zips.length');
  await is(`(()=>{const files=fflate.unzipSync(zips[0][1]);download=realDownload;
    return [Object.keys(files).sort(),JSON.parse(new TextDecoder().decode(files['House -b-.json'])).name,JSON.parse(new TextDecoder().decode(files['profile/profile.json'])).email]})()`,
  [['House -b-.json', 'profile/profile.json', 'Пісня з вокалом 2.json', 'Пісня з вокалом.json'].sort(), 'House <b>', 'ann@studio.invalid']);
  await size(360, 740);
  await is("[$('modal').scrollWidth<=$('modal').clientWidth,$('main').scrollWidth<=$('main').clientWidth]", [true, true], 'account at 360');
  await size(1440, 950);
  await E("$('removeAccount').click()");
  await wait("$('modal').querySelector('.ac-danger form')");
  await E(`window.removal=(email,password)=>{const f=$('modal').querySelector('.ac-danger form'),set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
    set.call(f.elements.email,email);f.elements.email.dispatchEvent(new Event('input',{bubbles:true}));f.elements.password.value=password}`);
  await E(`removal('ben@studio.invalid','${next}')`);
  await is("$('modal').querySelector('.ac-danger form button').disabled", true, 'another address');
  await E(`removal('ann@studio.invalid','${secret}')`);
  await wait("!$('modal').querySelector('.ac-danger form button').disabled");
  await E("$('modal').querySelector('.ac-danger form').requestSubmit()");
  await wait("$('modal').querySelector('.ac-danger .ac-error').textContent==='Невірний пароль'");
  await E(`removal('ann@studio.invalid','${next}');$('modal').querySelector('.ac-danger form').requestSubmit()`);
  await wait("window.$ && $('access') && !$('modal').open");
  await E(helpers + `enter('ann@studio.invalid','${next}')`);
  await wait("$('authError').textContent");
  console.log('PASS templates, card menu, a listener cannot change a project, account settings, ZIP of all projects and removal of the account');
}
