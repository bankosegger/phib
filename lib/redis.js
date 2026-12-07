const { Redis } = require('ioredis');

// Self-hosted Redis, by connection URL: redis://localhost:6379 by default,
// rediss:// for TLS, redis://:password@host:6379/0 when a password is set.
const client = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
  // Fail requests fast instead of hanging while Redis is unreachable; the
  // client reconnects on its own when it comes back.
  maxRetriesPerRequest: 3,
});

// Values are stored as JSON and read back from it, as Upstash's client did
// before the move to ioredis; handed an object, ioredis itself would store
// "[object Object]". A value that isn't JSON comes back as it is.
function decode(value) {
  if (value === null) {
    return null;
  }
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

// The routes call set() with { nx, xx } and scan() with { match, count }.
async function set(key, value, { nx, xx } = {}) {
  const json = JSON.stringify(value);
  if (nx) return client.set(key, json, 'NX');
  if (xx) return client.set(key, json, 'XX');
  return client.set(key, json);
}

async function scan(cursor, { match, count } = {}) {
  const args = [String(cursor)];
  if (match) args.push('MATCH', match);
  if (count) args.push('COUNT', Number(count));
  return client.scan(...args);
}

module.exports = {
  client,
  get: async (key) => decode(await client.get(key)),
  set,
  incr: (key) => client.incr(key),
  mget: async (...keys) => (await client.mget(...keys)).map(decode),
  del: (...keys) => client.del(...keys),
  scan,
};
