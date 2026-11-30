import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearGatekeeperVerified,
  GATEKEEPER_SESSION_KEY,
  GATEKEEPER_USERNAME,
  isGatekeeperVerified,
  markGatekeeperVerified,
  validateGatekeeperCredentials,
} from './gatekeeperLogic';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, val: string) => {
      map.set(key, val);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

test('validateGatekeeperCredentials accepts trimmed/case-insensitive admin@runbd with runbd123 and rejects invalid input', () => {
  assert.equal(GATEKEEPER_USERNAME, 'admin@runbd');
  assert.deepEqual(validateGatekeeperCredentials('admin@runbd', 'runbd123'), { ok: true });
  assert.deepEqual(validateGatekeeperCredentials('  Admin@RunBD  ', 'runbd123'), { ok: true });

  const emptyErr = validateGatekeeperCredentials('', 'runbd123');
  assert.equal(emptyErr.ok, false);

  const wrongPass = validateGatekeeperCredentials('admin@runbd', 'wrongpass');
  assert.equal(wrongPass.ok, false);

  const wrongUser = validateGatekeeperCredentials('kathy@runbd', 'runbd123');
  assert.equal(wrongUser.ok, false);
});

test('Gatekeeper sessionStorage helpers mark, detect, and clear verification state cleanly', () => {
  const mem = createMemoryStorage();
  assert.equal(isGatekeeperVerified(mem), false);

  markGatekeeperVerified(mem);
  assert.equal(mem.getItem(GATEKEEPER_SESSION_KEY), '1');
  assert.equal(isGatekeeperVerified(mem), true);

  clearGatekeeperVerified(mem);
  assert.equal(mem.getItem(GATEKEEPER_SESSION_KEY), null);
  assert.equal(isGatekeeperVerified(mem), false);
});
