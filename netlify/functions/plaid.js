const https = require('https');

exports.handler = async (event) => {
  const CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json'
  };
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: CORS, body: '' };
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers: CORS, body: JSON.stringify({ error: 'Method not allowed' }) };

  let body;
  try { body = JSON.parse(event.body || '{}'); }
  catch (e) { return { statusCode: 400, headers: CORS, body: JSON.stringify({ error: 'Invalid JSON' }) }; }

  const { client_id, secret } = body;
  if (!client_id || !secret) return { statusCode: 400, headers: CORS, body: JSON.stringify({ error: 'Missing client_id or secret' }) };

  const payload = JSON.stringify({
    client_id,
    secret,
    user: { client_user_id: 'user-' + Date.now() },
    client_name: 'WealthTrack',
    products: ['auth', 'transactions'],
    country_codes: ['US'],
    language: 'en'
  });

  try {
    const data = await postJSON('sandbox.plaid.com', '/link/token/create', payload);
    return { statusCode: 200, headers: CORS, body: JSON.stringify(data) };
  } catch (e) {
    return { statusCode: 500, headers: CORS, body: JSON.stringify({ error: e.message }) };
  }
};

function postJSON(host, path, body) {
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: host,
      path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body)
      }
    }, res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => {
        try { resolve(JSON.parse(d)); }
        catch (e) { reject(new Error('Invalid JSON from Plaid')); }
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}
