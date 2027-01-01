'use strict';

// The host sees navigation state only. Life keeps its data, pairing and
// actions inside its own controller, separate from the conversation stream.
window.createLifePane = function (api) {
  const byId = id => document.getElementById(id);
  const host = byId('life-host');
  const root = host.attachShadow({mode:'open'});
  const loading = byId('life-loading');
  const nav = byId('life-nav');
  const lock = byId('life-lock');
  const icons = {
    Today:'life-leaf', Dialogue:'chat', Diary:'memory-book', Library:'lib-folder',
    Memory:'save', Reviews:'lib-edit', Settings:'lib-settings',
  };
  let active = false, controller, started = false, current = '';
  function navButton(label) {
    const button = document.createElement('button');
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    const use = document.createElementNS(svg.namespaceURI,'use');
    svg.setAttribute('aria-hidden','true');
    use.setAttribute('href','#'+icons[label]);
    svg.append(use);
    button.append(svg, label);
    button.onclick = () => {
      if (matchMedia('(max-width: 1119px)').matches) api.showRail(false);
      controller.navigate(label);
    };
    return button;
  }
  function onView({paired, page='', labels=[]}) {
    byId('life-intro').hidden = paired;
    lock.hidden = !paired;
    nav.hidden = !labels.length;
    if (nav.children.length !== labels.length) nav.replaceChildren(...labels.map(navButton));
    for (const button of nav.children) {
      if (button.textContent === page) button.setAttribute('aria-current','page');
      else button.removeAttribute('aria-current');
    }
    if (page !== current) byId('life-viewport').scrollTop = 0;
    current = page;
    byId('life-title').textContent = page;
  }
  lock.onclick = () => controller?.lock();

  async function start() {
    started = true;
    loading.textContent = 'Opening Life…';
    try {
      const [module, template] = await Promise.all([
        import('/life/app.js'),
        fetch('/life/index.html',{credentials:'omit',redirect:'error'}).then(response => {
          if (!response.ok) throw Error('Template unavailable');
          return response.text();
        }),
      ]);
      const doc = new DOMParser().parseFromString(template,'text/html');
      const layout = document.createElement('div');
      layout.className = 'life-layout';
      for (const selector of ['header','main']) {
        const section = document.importNode(doc.body.querySelector(selector),true);
        section.hidden = selector === 'header';
        layout.append(section);
      }
      const sheet = document.createElement('link');
      sheet.rel = 'stylesheet';
      sheet.href = '/life/styles.css';
      await new Promise((resolve,reject) => {
        sheet.onload = resolve;
        sheet.onerror = reject;
        root.replaceChildren(sheet,layout);
      });
      controller = module.mountLife(root,{
        demoOnly:api.state.simulated, temporary:!api.state.persistent, onView,
      });
      host.hidden = false;
      loading.hidden = true;
      controller.activate(active);
    } catch {
      const retry = document.createElement('button');
      retry.textContent = 'Try again';
      retry.onclick = start;
      loading.replaceChildren('Life couldn’t open. Check the Nexus terminal. ',retry);
    }
  }

  return {
    update(isLife) {
      if (isLife !== active) {
        active = isLife;
        controller?.activate(active);
        if (active || location.hash==='#life') {
          history.replaceState(null,'',location.pathname+location.search+(active?'#life':''));
        }
      }
      if (active && !started && api.connected) {
        byId('life-badge').textContent = api.state.persistent?'Offline':'Temporary';
        start();
      } else if (active && !started) loading.textContent = 'Waiting for Nexus to connect…';
    },
  };
};
