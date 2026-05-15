const https = require('https');

exports.handler = async (event) => {
  const CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json'
  };
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: CORS, body: '' };

  const { q, game, cardid } = event.queryStringParameters || {};
  if (!q) return { statusCode: 400, headers: CORS, body: JSON.stringify({ error: 'Missing query' }) };

  const gameTag = {
    onepiece: 'One Piece card',
    pokemon: 'Pokemon card',
    nfl: 'NFL football card',
    nba: 'NBA basketball card'
  }[game] || 'One Piece card';

  // Build search query — include card ID if provided for accuracy
  const searchQ = cardid ? `${q} ${cardid} ${gameTag}` : `${q} ${gameTag}`;
  const ebayUrl = `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(searchQ)}&LH_Sold=1&LH_Complete=1&_sop=13&_ipg=10`;

  try {
    const html = await getHTML(ebayUrl);
    const results = parseEbay(html, game || 'onepiece', searchQ);
    return { statusCode: 200, headers: CORS, body: JSON.stringify(results) };
  } catch (e) {
    return { statusCode: 500, headers: CORS, body: JSON.stringify({ error: e.message }) };
  }
};

function getHTML(url) {
  return new Promise((resolve, reject) => {
    https.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9'
      }
    }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return getHTML(res.headers.location).then(resolve).catch(reject);
      }
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => resolve(d));
    }).on('error', reject);
  });
}

function parseEbay(html, game, searchQ) {
  const results = [];
  const seen = new Set();

  const itemRe = /<li[^>]+s-item[^>]*>([\s\S]*?)<\/li>/g;
  const titleRe = /class="s-item__title"[^>]*>(?:<span[^>]*>)?([^<]+)/;
  const priceRe = /class="s-item__price"[^>]*>[\s\S]*?\$([0-9,]+\.?[0-9]*)/;
  const imgRe   = /s-item__image-img[^>]+src="([^"]+)"/;

  let m;
  const prices = [];

  while ((m = itemRe.exec(html)) !== null) {
    const chunk = m[1];
    const titleM = titleRe.exec(chunk);
    if (!titleM) continue;
    const title = titleM[1]
      .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ').trim();
    if (!title || title === 'Shop on eBay' || title.length < 3) continue;
    if (seen.has(title)) continue;
    seen.add(title);

    const priceM = priceRe.exec(chunk);
    const price = priceM ? parseFloat(priceM[1].replace(',', '')) : 0;
    if (price > 0) prices.push(price);

    let image = '';
    const imgM = imgRe.exec(chunk);
    if (imgM) {
      image = imgM[1].replace(/s-l\d+/, 's-l400');
    }

    results.push({ name: title, price, image, game });
    if (results.length >= 8) break;
  }

  // Average of last 5 sold prices
  const last5 = prices.slice(0, 5);
  const avg = last5.length ? parseFloat((last5.reduce((a, b) => a + b, 0) / last5.length).toFixed(2)) : 0;

  return { results, avgPrice: avg, priceCount: last5.length, searchQ };
}
