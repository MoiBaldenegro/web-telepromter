export const SCRIPT_STATUS = { PENDING: 'pending', RECORDED: 'recorded' };
export const SCRIPT_PAGE_SIZE = 20;

function unwrap({ data, error }) {
  if (error) throw error;
  return data;
}

export function createScriptLibrary(client) {
  const scripts = () => client.from('scripts');

  return {
    async list(status, page) {
      const offset = page * SCRIPT_PAGE_SIZE;
      let query = scripts().select('id,title,status')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false });
      if (status) query = query.eq('status', status);
      const rows = unwrap(await query.range(offset, offset + SCRIPT_PAGE_SIZE));
      return { rows: rows.slice(0, SCRIPT_PAGE_SIZE), hasNext: rows.length > SCRIPT_PAGE_SIZE };
    },

    async open(id) {
      return unwrap(await scripts().select('id,title,body,format').eq('id', id).single());
    },

    async insert({ id, title, body, format }) {
      return unwrap(await scripts().insert({ id, title, body, format }).select('id,status').single());
    },

    async save({ id, title, body, format }) {
      // Keep the same ID on retry and leave status out of content updates.
      unwrap(await scripts().upsert({ id, title, body, format }, { defaultToNull: false }));
    },

    async setStatus(id, status) {
      unwrap(await scripts().update({ status }).eq('id', id).select('id').single());
    },
  };
}
