import('./api/account/signup.ts').then(async (mod) => {
  const handler = mod.default;
  let statusCode = 0;
  let body = '';
  const req = {
    method: 'POST',
    headers: { 'content-type': 'application/json', host: 'localhost' },
    body: { email: 'local-test@x.example', plan: 'free' },
  };
  const res = {
    setHeader(k, v) { this.headers = this.headers || {}; this.headers[k] = v; },
    status(c) { statusCode = c; this.statusCode = c; return this; },
    json(o) { body = JSON.stringify(o); console.log('OK', statusCode, body); return this; },
    end() { return this; },
  };
  try {
    await handler(req, res);
  } catch (e) {
    console.log('CRASH:', e.message);
    console.log(e.stack);
  }
}).catch(e => {
  console.log('IMPORT FAIL:', e.message);
  console.log(e.stack);
});
