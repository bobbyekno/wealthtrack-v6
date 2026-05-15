const https = require('https');

exports.handler = async (event) => {
  const CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json'
  };
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: CORS, body: '' };

  const { steam_id, key } = event.queryStringParameters || {};
  if (!steam_id || !key) return { statusCode: 400, headers: CORS, body: JSON.stringify({ error: 'Missing steam_id or key' }) };

  try {
    // Step 1: Get inventory from steamwebapi
    const invUrl = `https://www.steamwebapi.com/steam/api/inventory?key=${encodeURIComponent(key)}&steam_id=${encodeURIComponent(steam_id)}&game=cs2&parse=1`;
    const invData = await getJSON(invUrl);
    if (invData.error || invData.message) throw new Error(invData.error || invData.message);

    // Step 2: Parse skins
    const items = Array.isArray(invData) ? invData : Object.values(invData);
    const WEAR_TIERS = ['Factory New', 'Minimal Wear', 'Field-Tested', 'Well-Worn', 'Battle-Scarred'];
    const seen = new Set();
    const skins = [];

    items.forEach(item => {
      const name = item.markethashname || item.market_hash_name || item.marketname || item.name || '';
      if (!name || seen.has(name)) return;
      const wear = WEAR_TIERS.find(w => name.includes(w));
      if (!wear || !name.includes(' | ')) return;
      seen.add(name);
      skins.push({ name, wear, price: 0 });
    });

    // Step 3: Fetch CSFloat lowest listed price for each skin
    // CSFloat public API — no auth needed, rate limit friendly
    const priced = await Promise.all(
      skins.slice(0, 100).map(async skin => {
        try {
          const cfUrl = `https://csfloat.com/api/v1/listings?market_hash_name=${encodeURIComponent(skin.name)}&sort_by=price&order=asc&limit=1`;
          const cf = await getJSON(cfUrl);
          const price = cf.data && cf.data.length > 0 ? cf.data[0].price / 100 : 0;
          return { ...skin, price };
        } catch (e) {
          return { ...skin, price: 0 };
        }
      })
    );

    return { statusCode: 200, headers: CORS, body: JSON.stringify(priced) };
  } catch (e) {
    return { statusCode: 500, headers: CORS, body: JSON.stringify({ error: e.message }) };
  }
};

function getJSON(url) {
  return new Promise((resolve, reject) => {
    https.get(url, {
      headers: { 'User-Agent': 'WealthTrack/1.0' }
    }, res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => {
        try { resolve(JSON.parse(d)); }
        catch (e) { reject(new Error('Invalid JSON')); }
      });
    }).on('error', reject);
  });
}
