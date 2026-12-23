// Loaded into the API before its own code (node -r): everything outside the machine is played here, on port 4997.
// SMS, Telegram, Gemini, OpenAI, Google sign-in, push, R2 and Weaviate. GET /outbox shows what the API sent out.
const http = require('http');

const outbox = [];
const files = new Map();
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
const vector = (text) => Array.from({ length: 8 }, (_, i) => ((text.length * (i + 3)) % 17) / 17);

const real = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(String(url?.url ?? url));
  if (['127.0.0.1', 'localhost'].includes(u.hostname)) return real(url, init);
  const text = typeof init.body === 'string' ? init.body : '';
  const body = text ? (text[0] === '{' ? JSON.parse(text) : Object.fromEntries(new URLSearchParams(text))) : init.body;
  if (u.hostname === 'notify.eskiz.uz') {
    if (u.pathname.endsWith('/login')) return json({ data: { token: 't' } });
    outbox.push({ to: 'sms', text: body.message });
    return json({ id: '1', status: 'waiting' });
  }
  if (u.hostname === 'api.telegram.org') {
    const get = (k) => (body instanceof FormData ? body.get(k) : body[k]);
    const chat = String(get('chat_id'));
    outbox.push({ to: 'telegram', chat, text: get('text') ?? get('caption'), file: get('document')?.name });
    return chat.endsWith('403')
      ? json({ ok: false, error_code: 403, description: 'blocked' }, 403)
      : json({ ok: true, result: {} });
  }
  if (u.hostname === 'generativelanguage.googleapis.com') {
    if (u.pathname.endsWith(':embedContent')) return json({ embedding: { values: vector(body.content.parts[0].text) } });
    const answer = (text) => ({
      candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }],
      usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 2 },
    });
    outbox.push({ to: 'gemini', body });
    if (u.pathname.endsWith(':generateContent')) return json(answer('Javob [1]'));
    return new Response(['Ja', 'vob [1]'].map((t) => `data: ${JSON.stringify(answer(t))}\r\n\r\n`).join(''));
  }
  throw new Error(`The test does not know ${u.host}`);
};

require('google-auth-library').OAuth2Client.prototype.verifyIdToken = async ({ idToken, audience }) => {
  const p = JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString());
  if (!audience || p.aud !== audience) throw new Error('wrong audience');
  return { getPayload: () => p };
};

const rows = new Map();
const pass = (f, id, row) => (f?.filters ? f.filters.every((x) => pass(x, id, row)) : f(id, row));
const pick = (f, limit) => [...rows].filter(([id, r]) => pass(f, id, r)).slice(0, limit);
const collection = {
  filter: {
    byProperty: (p) => ({ equal: (v) => (_, r) => r.properties[p] === v }),
    byId: () => ({ containsAny: (ids) => (id) => ids.includes(id) }),
  },
  query: {
    fetchObjects: async ({ filters, limit }) => ({
      objects: pick(filters, limit).map(([uuid, r]) => ({ uuid, properties: r.properties, metadata: { creationTime: r.at } })),
    }),
    nearVector: async (_, { filters, limit }) => ({
      objects: pick(filters, limit).map(([uuid, r]) => ({ uuid, properties: r.properties, metadata: { distance: 0.1 } })),
    }),
  },
  data: {
    insert: async (o) => {
      const id = `w${rows.size}-${Date.now()}-${Math.random()}`;
      rows.set(id, { ...o, at: new Date() });
      return id;
    },
    deleteMany: async (f) => {
      const out = pick(f, Infinity);
      out.forEach(([id]) => rows.delete(id));
      return { matches: out.length, successful: out.length, failed: 0 };
    },
  },
};
const weaviate = require('weaviate-client');
(weaviate.default ?? weaviate).connectToCustom = async () => ({
  isReady: async () => true,
  getMeta: async () => ({ version: 'fake', hostname: 'fake', modules: {} }),
  collections: { exists: async () => true, get: () => collection },
  close: async () => undefined,
});

const firebase = require('firebase-admin');
firebase.initializeApp({ projectId: 'live-test' });
Object.getPrototypeOf(firebase.messaging()).sendEachForMulticast = async (m) => {
  outbox.push({ to: 'push', tokens: m.tokens, title: m.notification?.title });
  const responses = m.tokens.map((t) =>
    t.startsWith('dead') ? { success: false, error: { code: 'messaging/registration-token-not-registered' } } : { success: true }
  );
  return {
    responses,
    successCount: responses.filter((r) => r.success).length,
    failureCount: responses.filter((r) => !r.success).length,
  };
};

http
  .createServer((q, r) => {
    const parts = [];
    q.on('data', (c) => parts.push(c)).on('end', () => {
      const path = decodeURIComponent(q.url.split('?')[0]);
      if (path === '/outbox') return r.end(JSON.stringify(outbox));
      if (path === '/openai/chat/completions') {
        outbox.push({ to: 'openai', body: JSON.parse(Buffer.concat(parts).toString()) });
        r.setHeader('content-type', 'application/json');
        return r.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'Murabbiy javobi' } }] }));
      }
      const key = path.replace(/^\/(bucket|pub)\/?/, '');
      if (q.method === 'PUT') {
        files.set(key, { data: Buffer.concat(parts), type: q.headers['content-type'] });
        return r.end();
      }
      if (q.method === 'DELETE') {
        r.statusCode = 204;
        files.delete(key);
        return r.end();
      }
      const f = files.get(key);
      if (key && !f) r.statusCode = 404;
      if (f?.type) r.setHeader('content-type', f.type);
      r.end(q.method === 'HEAD' ? undefined : f?.data);
    });
  })
  .listen(4997, '127.0.0.1')
  .unref();
