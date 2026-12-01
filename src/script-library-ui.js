import { createClient } from '@supabase/supabase-js';
import { createScriptLibrary, SCRIPT_STATUS } from './script-library.js';

export function mountScriptLibrary({ config, readEditor, writeEditor, isRecording }) {
  const client = createClient(config.url, config.key, { auth: { detectSessionInUrl: false } });
  const library = createScriptLibrary(client);
  const get = (name) => document.querySelector(`#library-${name}`);
  const login = get('login');
  const content = get('content');
  const message = get('message');
  const title = get('title');
  const save = get('save');
  const blank = get('new');
  const filter = get('filter');
  const list = get('list');
  const empty = get('empty');
  const prev = get('prev');
  const next = get('next');
  const reload = get('reload');
  const logout = get('logout');

  let owner;
  let generation = 0;
  let busy = false;
  let draftId = null;
  let saved = null;
  let editorRevision = 0;
  let page = 0;

  function draft() {
    return { ...readEditor(), title: title.value.trim() };
  }

  function isDirty() {
    const { body, format, title } = draft();
    if (!saved) return Boolean(body.trim() || title);
    return body !== saved.body || format !== saved.format || title !== saved.title;
  }

  function updateControls() {
    const editorLocked = busy || isRecording();
    save.disabled = editorLocked || !title.value.trim() || !readEditor().body.trim();
    save.textContent = saved ? 'Guardar cambios' : 'Guardar guion';
    title.disabled = blank.disabled = editorLocked;
    filter.disabled = prev.disabled = next.disabled = reload.disabled = logout.disabled = busy;
    for (const field of login.elements) field.disabled = busy;
    for (const button of list.querySelectorAll('button')) {
      button.disabled = button.classList.contains('library-open') ? editorLocked : busy;
    }
  }

  function editorChanged() {
    editorRevision++;
    updateControls();
  }

  function showDraft(id, script) {
    draftId = id;
    saved = id ? script : null;
    title.value = script.title;
    writeEditor(script);
  }

  function mayReplaceDraft() {
    return !isDirty() || window.confirm('¿Descartar los cambios del guion actual?');
  }

  async function run(action, errorMessage) {
    if (busy) return;
    busy = true;
    const current = generation;
    updateControls();
    try {
      await action(() => current === generation);
    } catch {
      if (current === generation) message.textContent = errorMessage;
    } finally {
      if (current === generation) {
        busy = false;
        updateControls();
      }
    }
  }

  function renderList(rows, hasNext) {
    list.replaceChildren();
    for (const script of rows) {
      const recorded = script.status === SCRIPT_STATUS.RECORDED;
      const row = document.createElement('li');
      const label = document.createElement('strong');
      label.textContent = script.title;
      const status = document.createElement('span');
      status.textContent = recorded ? 'Grabado' : 'Pendiente';
      const actions = document.createElement('div');
      actions.className = 'library-actions';
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'mx-button library-open';
      open.textContent = 'Abrir';
      open.setAttribute('aria-label', `Abrir ${script.title}`);
      open.addEventListener('click', () => {
        if (!mayReplaceDraft()) return;
        const revision = editorRevision;
        void run(async (current) => {
          const loaded = await library.open(script.id);
          if (!current()) return;
          if (isRecording() || editorRevision !== revision) {
            message.textContent = 'El guion actual cambió. Vuelve a pulsar Abrir para cargar el guion guardado.';
            return;
          }
          showDraft(script.id, loaded);
          message.textContent = 'Guion abierto en el editor.';
        }, 'No se pudo abrir el guion. Vuelve a intentarlo.');
      });
      const change = document.createElement('button');
      change.type = 'button';
      change.className = 'mx-button';
      change.textContent = recorded ? 'Marcar como pendiente' : 'Marcar como grabado';
      change.setAttribute('aria-label', `${change.textContent}: ${script.title}`);
      change.addEventListener('click', () => {
        const newStatus = recorded ? SCRIPT_STATUS.PENDING : SCRIPT_STATUS.RECORDED;
        void run(async (current) => {
          await library.setStatus(script.id, newStatus);
          if (current()) await loadList(current, 'Estado actualizado.');
        }, 'No se pudo cambiar el estado. Vuelve a intentarlo.');
      });
      actions.append(open, change);
      row.append(label, status, actions);
      list.append(row);
    }
    empty.hidden = rows.length > 0;
    prev.hidden = page === 0;
    next.hidden = !hasNext;
    updateControls();
  }

  async function loadList(current, success = '') {
    message.textContent = 'Cargando guiones…';
    try {
      let result = await library.list(filter.value, page);
      if (!current()) return;
      if (page > 0 && !result.rows.length) {
        page = 0;
        result = await library.list(filter.value, page);
      }
      if (!current()) return;
      renderList(result.rows, result.hasNext);
      message.textContent = success;
    } catch {
      if (!current()) return;
      list.replaceChildren();
      empty.hidden = prev.hidden = next.hidden = true;
      message.textContent = `${success ? `${success} ` : ''}No se pudo cargar la lista. Pulsa Actualizar lista para reintentar.`;
    }
  }

  login.addEventListener('submit', (event) => {
    event.preventDefault();
    const email = get('email').value.trim();
    const password = get('password').value;
    get('password').value = '';
    void run(async () => {
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw error;
    }, 'No se pudo iniciar sesión. Revisa tus datos y vuelve a intentarlo.');
  });

  logout.addEventListener('click', () => {
    void run(async () => {
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error) throw error;
    }, 'No se pudo cerrar sesión. Vuelve a intentarlo.');
  });

  title.addEventListener('input', editorChanged);
  save.addEventListener('click', () => {
    void run(async (current) => {
      draftId ??= crypto.randomUUID();
      const script = draft();
      await library.save({ id: draftId, ...script });
      if (!current()) return;
      saved = script;
      await loadList(current, 'Guion guardado.');
    }, 'No se pudo guardar el guion. Tu texto sigue en el editor.');
  });

  blank.addEventListener('click', () => {
    if (!mayReplaceDraft()) return;
    showDraft(null, { body: '', format: 'markdown', title: '' });
    message.textContent = '';
    document.querySelector('#script').focus();
  });

  function goTo(target) {
    page = target;
    void run(loadList);
  }

  filter.addEventListener('change', () => goTo(0));
  reload.addEventListener('click', () => goTo(page));
  prev.addEventListener('click', () => goTo(page - 1));
  next.addEventListener('click', () => goTo(page + 1));

  message.textContent = 'Comprobando sesión…';
  client.auth.onAuthStateChange((_event, session) => {
    const id = session?.user.id ?? null;
    if (owner === id) return;
    owner = id;
    generation++;
    busy = false;
    draftId = saved = null;
    page = 0;
    filter.value = '';
    list.replaceChildren();
    empty.hidden = prev.hidden = next.hidden = true;
    login.hidden = Boolean(id);
    content.hidden = !id;
    message.textContent = id ? 'Cargando guiones…' : 'Inicia sesión para ver y guardar tus guiones.';
    updateControls();
    if (id) {
      const current = generation;
      // Leave the Auth callback before making requests with the same client.
      setTimeout(() => {
        if (generation === current) goTo(0);
      }, 0);
    }
  });

  return { editorChanged, updateControls };
}
