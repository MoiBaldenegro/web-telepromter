export const SCRIPT_STATUS = { PENDING: 'pending', RECORDED: 'recorded' };
export const SCRIPT_VIDEO_TYPES = ['short', 'long'];
export const SCRIPT_PAGE_SIZE = 20;

function unwrap({ data, error }) {
  if (error) throw error;
  return data;
}

export function createScriptLibrary(client) {
  const scripts = () => client.from('scripts');

  return {
    async list(status, page, videoType) {
      const offset = page * SCRIPT_PAGE_SIZE;
      let query = scripts().select('id,title,status,video_type')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false });
      if (status) query = query.eq('status', status);
      if (videoType === 'unclassified') query = query.is('video_type', null);
      else if (videoType) query = query.eq('video_type', videoType);
      const rows = unwrap(await query.range(offset, offset + SCRIPT_PAGE_SIZE));
      return { rows: rows.slice(0, SCRIPT_PAGE_SIZE), hasNext: rows.length > SCRIPT_PAGE_SIZE };
    },

    async open(id) {
      return unwrap(await scripts().select('id,title,body,format,video_type').eq('id', id).single());
    },

    async insert({ id, title, body, format, video_type }) {
      return unwrap(await scripts().insert({ id, title, body, format, video_type }).select('id,status').single());
    },

    async save({ id, title, body, format, video_type }) {
      // Keep the same ID on retry and leave status out of content updates.
      unwrap(await scripts().upsert({ id, title, body, format, video_type }, { defaultToNull: false }));
    },

    async setStatus(id, status) {
      unwrap(await scripts().update({ status }).eq('id', id).select('id').single());
    },
  };
}
