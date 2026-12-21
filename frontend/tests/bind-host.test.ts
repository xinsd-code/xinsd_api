import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { resolveListen } = require('../scripts/bind-host.js') as {
  resolveListen: (input: { password?: string; envHostname?: string; args?: string[] }) => {
    hostname: string | null;
    args: string[];
    error: string | null;
  };
};

test('no password rejects a trailing public hostname', () => {
  const decision = resolveListen({
    password: '',
    envHostname: '0.0.0.0',
    args: ['--hostname', '0.0.0.0', '--port', '61200'],
  });
  assert.equal(decision.hostname, null);
  assert.match(decision.error || '', /0\.0\.0\.0/);
  assert.deepEqual(decision.args, ['--port', '61200']);
});

test('no password rejects short -H and a later duplicate', () => {
  const decision = resolveListen({
    password: '',
    args: ['-H', '127.0.0.1', '--hostname=0.0.0.0'],
  });
  assert.equal(decision.hostname, null);
  assert.match(decision.error || '', /0\.0\.0\.0/);
});

test('no password keeps loopback and drops hostname flags', () => {
  const decision = resolveListen({
    password: '',
    envHostname: '0.0.0.0',
    args: ['--port', '3000', '--hostname', 'localhost'],
  });
  assert.equal(decision.error, null);
  assert.equal(decision.hostname, '127.0.0.1');
  assert.deepEqual(decision.args, ['--port', '3000']);
});

test('a password lets the last hostname win', () => {
  const decision = resolveListen({
    password: 'secret',
    envHostname: '127.0.0.1',
    args: ['--hostname', '127.0.0.1', '-H', '0.0.0.0'],
  });
  assert.equal(decision.error, null);
  assert.equal(decision.hostname, '0.0.0.0');
  assert.deepEqual(decision.args, []);
});
