// Handler-level checks for the compiled function. Every outbound call is
// stubbed, so the tests need no credentials and no network.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const https = require('node:https');
const { Readable } = require('node:stream');
const { EventEmitter } = require('node:events');
const { describe, it, before, after, beforeEach } = require('node:test');

const CHANNEL_SECRET = 'test-channel-secret';

process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: 'cc-quotes' });
process.env.LINE_CHANNEL_SECRET = CHANNEL_SECRET;
process.env.LINE_CHANNEL_ACCESS_TOKEN = 'test-channel-access-token';

const FIXTURES = {
  'api.bitflyer.jp': { best_bid: 1000000, best_ask: 1001000 },
  'coincheck.com': { ask: 2002000, bid: 2000000 },
  'api.zaif.jp': { ask: 3003000, bid: 3000000 },
  'bitcoin.dmm.com': { rate: { btc_jpy: { type: 'BTC/JPY', ask_value: '4004000', bid_value: '4000000' } } },
  'coin.z.com': {
    data: [
      { productId: 1001, ask: 5001000, bid: 5000000 },
      { productId: 1002, ask: 5002000, bid: 5001000 },
      { productId: 1003, ask: 5003000, bid: 5002000 },
      { productId: 1004, ask: 5004000, bid: 5003000 },
      { productId: 1005, ask: 5005000, bid: 5004000 },
    ],
  },
};

const real = { get: https.get, request: https.request, fetch: globalThis.fetch };
let priceCalls = [];
let lineReplies = [];

function respond(payload) {
  const stream = new Readable({ read() {} });
  stream.push(JSON.stringify(payload));
  stream.push(null);
  stream.statusCode = 200;
  stream.headers = {};
  return stream;
}

before(() => {
  https.get = (url, callback) => {
    priceCalls.push(String(url));
    const host = new URL(url).hostname;
    if (!FIXTURES[host]) throw new Error(`unstubbed https.get for ${host}`);
    const stream = respond(FIXTURES[host]);
    setImmediate(() => callback(stream));
    return new EventEmitter();
  };

  https.request = (options, callback) => {
    const host = typeof options === 'string' ? new URL(options).hostname : options.hostname;
    priceCalls.push(`https://${host}`);
    const request = new EventEmitter();
    request.setHeader = () => {};
    request.write = () => true;
    request.end = () => {
      const stream = respond(FIXTURES[host]);
      setImmediate(() => callback(stream));
    };
    return request;
  };

  globalThis.fetch = async (url, init) => {
    const request = JSON.parse(String((init && init.body) || '{}'));
    lineReplies.push({ url: String(url), messages: request.messages, replyToken: request.replyToken });
    return { ok: true, status: 200, headers: new Map(), json: async () => ({}), text: async () => '{}' };
  };
});

after(() => {
  https.get = real.get;
  https.request = real.request;
  globalThis.fetch = real.fetch;
});

beforeEach(() => {
  priceCalls = [];
  lineReplies = [];
});

// The handler and the tickers are loaded after the stubs are installed.
const load = () => {
  const index = require('../lib/index');
  const tickers = require('../lib/tickers');
  return { quote: index.quote, ...tickers };
};

function fakeResponse() {
  const response = { statusCode: 200, body: undefined, ended: false };
  response.status = (code) => { response.statusCode = code; return response; };
  response.setHeader = () => response;
  response.getHeader = () => undefined;
  response.write = () => true;
  response.send = (body) => { response.body = body; response.ended = true; return response; };
  response.json = (body) => { response.body = body; response.ended = true; return response; };
  response.end = (body) => {
    if (body !== undefined) response.body = body;
    response.ended = true;
    return response;
  };
  return response;
}

async function invoke(quote, request) {
  const response = fakeResponse();
  const pending = quote(request, response);
  if (pending && typeof pending.catch === 'function') pending.catch(() => {});
  const deadline = Date.now() + 2000;
  while (!response.ended && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.equal(response.ended, true, 'handler left the request open');
  return response;
}

function lineRequest(text, options) {
  const signature = options && options.signature;
  const body = {
    events: [{
      type: 'message',
      replyToken: 'test-reply-token',
      source: { userId: 'U123', type: 'user' },
      message: { type: 'text', id: '1', text },
    }],
  };
  const digest = crypto.createHmac('sha256', CHANNEL_SECRET).update(JSON.stringify(body)).digest('base64');
  return {
    body,
    headers: { 'x-line-signature': signature === undefined ? digest : signature },
    method: 'POST',
    get: () => 'example.cloudfunctions.net',
    protocol: 'https',
  };
}

function dialogflowRequest(market, exchange) {
  return {
    body: {
      responseId: 'response-1',
      session: 'projects/cc-quotes/agent/sessions/abc',
      queryResult: {
        queryText: `${market} ${exchange}`,
        parameters: { market, exchange },
        allRequiredParamsPresent: true,
        action: 'quote_action',
        intent: { displayName: 'quote_action', name: 'projects/cc-quotes/agent/intents/1' },
        languageCode: 'ja',
      },
      originalDetectIntentRequest: { payload: {} },
    },
    headers: { host: 'example.cloudfunctions.net', 'content-type': 'application/json' },
    method: 'POST',
    get: () => 'example.cloudfunctions.net',
    protocol: 'https',
  };
}

describe('price lookups', () => {
  it('expands a bare symbol to a yen pair', () => {
    const { toFullSym } = load();
    assert.equal(toFullSym('BTC'), 'BTC/JPY');
    assert.equal(toFullSym('ETH/BTC'), 'ETH/BTC');
  });

  it('reads bitflyer, zaif, coincheck and gmo in their wire formats', async () => {
    const { getBidAsk } = load();
    assert.deepEqual(await getBidAsk('bitflyer', 'ETH/JPY'), { bid: 1000000, ask: 1001000 });
    assert.match(priceCalls[0], /product_code=ETH_JPY$/);

    assert.deepEqual(await getBidAsk('zaif', 'BTC/JPY'), { bid: 3000000, ask: 3003000 });
    assert.match(priceCalls[1], /ticker\/btc_jpy$/);

    assert.deepEqual(await getBidAsk('coincheck', 'BTC/JPY'), { bid: 2000000, ask: 2002000 });

    assert.deepEqual(await getBidAsk('gmo', 'XRP/JPY'), { bid: 5004000, ask: 5005000 });
  });

  it('rejects an exchange or pair it cannot serve', async () => {
    const { getBidAsk } = load();
    await assert.rejects(() => getBidAsk('stonks', 'BTC/JPY'), /Does not support exchange: stonks/);
    await assert.rejects(() => getBidAsk('coincheck', 'ETH/JPY'), /Coincheck does not support this symbol: ETH\/JPY/);
  });
});

describe('LINE webhook', () => {
  it('answers a bare symbol with the default exchange quote', async () => {
    const { quote } = load();
    const response = await invoke(quote, lineRequest('btc'));

    assert.deepEqual(priceCalls, ['https://api.zaif.jp/api/1/ticker/btc_jpy']);
    assert.equal(lineReplies.length, 1);
    assert.equal(lineReplies[0].replyToken, 'test-reply-token');
    assert.deepEqual(lineReplies[0].messages, [
      { type: 'text', text: 'BTC/JPY (zaif): Bid 3,000,000 / Ask 3,003,000' },
    ]);
  });

  it('honours the exchange named in the message', async () => {
    const { quote } = load();
    await invoke(quote, lineRequest('eth bitflyer'));

    assert.deepEqual(lineReplies[0].messages, [
      { type: 'text', text: 'ETH/JPY (bitflyer): Bid 1,000,000 / Ask 1,001,000' },
    ]);
  });

  it('rejects a request whose signature does not match', async () => {
    const { quote } = load();
    const response = await invoke(quote, lineRequest('btc', { signature: 'deadbeef' }));

    assert.equal(response.statusCode, 401);
    assert.equal(response.body, 'なんかおかしいですね。もう一回やってみてください。');
    assert.equal(priceCalls.length, 0);
    assert.equal(lineReplies.length, 0);
  });
});

describe('Google Assistant webhook', () => {
  it('answers the quote intent with an ask and bid', async () => {
    const { quote } = load();
    const response = await invoke(quote, dialogflowRequest('btc', 'zaif'));

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.fulfillmentText, 'Ask is 3003000, bid is 3000000 for BTC on zaif');
    assert.equal(
      response.body.payload.google.richResponse.items[0].simpleResponse.textToSpeech,
      'Ask is 3003000, bid is 3000000 for BTC on zaif',
    );
    assert.equal(response.body.payload.google.expectUserResponse, false);
  });

  it('routes the request to the exchange named by the intent parameters', async () => {
    const { quote } = load();
    const response = await invoke(quote, dialogflowRequest('eth', 'bitflyer'));

    assert.deepEqual(priceCalls, ['https://api.bitflyer.jp/v1/ticker?product_code=ETH_JPY']);
    assert.equal(response.body.fulfillmentText, 'Ask is 1001000, bid is 1000000 for ETH on bitflyer');
  });
});
