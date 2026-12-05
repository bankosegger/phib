const { Redis } = require('ioredis');

// Self-hosted Redis, by connection URL: redis://localhost:6379 by default,
// rediss:// for TLS, redis://:password@host:6379/0 when a password is set.
const client = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
  // Fail requests fast instead of hanging while Redis is unreachable; the
  // client reconnects on its own when it comes back.
  maxRetriesPerRequest: 3,
});

// The routes call set() with { nx, xx } and scan() with { match, count }.
async function set(key, value, { nx, xx } = {}) {
  if (nx) return client.set(key, value, 'NX');
  if (xx) return client.set(key, value, 'XX');
  return client.set(key, value);
}

async function scan(cursor, { match, count } = {}) {
  const args = [String(cursor)];
  if (match) args.push('MATCH', match);
  if (count) args.push('COUNT', Number(count));
  return client.scan(...args);
}

module.exports = {
  client,
  get: (key) => client.get(key),
  set,
  incr: (key) => client.incr(key),
  mget: (...keys) => client.mget(...keys),
  del: (...keys) => client.del(...keys),
  scan,
};
