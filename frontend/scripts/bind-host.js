const { spawn } = require('child_process');
const { resolve } = require('path');

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function splitHostname(args) {
  const rest = [];
  const specified = [];
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--hostname' || arg === '-H') {
      specified.push(args[i + 1] ?? '');
      i += 1;
      continue;
    }
    if (arg.startsWith('--hostname=')) {
      specified.push(arg.slice('--hostname='.length));
      continue;
    }
    rest.push(arg);
  }
  return { rest, specified };
}

function isLoopback(host) {
  return LOOPBACK.has(String(host || '').trim());
}

/**
 * 无口令时最终监听地址只能是回环。`--hostname` / `-H` 写在后面也会被拿掉，
 * 出现外网地址则直接拒绝启动，避免 Next 按最后一次参数对外监听。
 */
function resolveListen({ password, envHostname, args }) {
  const { rest, specified } = splitHostname(args || []);
  const locked = !String(password || '').trim();
  if (locked) {
    const external = specified.find((host) => !isLoopback(host));
    if (external !== undefined) {
      return {
        hostname: null,
        args: rest,
        error: `未设置 APP_ADMIN_PASSWORD 时不能监听 ${external || '(空地址)'}。请先设置口令，或去掉 --hostname / -H。`,
      };
    }
    return { hostname: '127.0.0.1', args: rest, error: null };
  }
  const hostname = specified.length > 0 ? specified[specified.length - 1] : (envHostname || '0.0.0.0');
  return { hostname, args: rest, error: null };
}

function main() {
  const password = (process.env.APP_NAMED_PASSWORDS || process.env.APP_ADMIN_PASSWORD || '').trim();
  const command = process.argv[2] === 'start' ? 'start' : 'dev';
  const decision = resolveListen({
    password,
    envHostname: process.env.HOSTNAME,
    args: process.argv.slice(3),
  });
  if (decision.error) {
    console.error(decision.error);
    process.exit(1);
  }
  const nextBin = resolve(__dirname, '../node_modules/next/dist/bin/next');
  const child = spawn(process.execPath, [nextBin, command, ...decision.args, '--hostname', decision.hostname], {
    stdio: 'inherit',
    env: { ...process.env, HOSTNAME: decision.hostname },
  });
  child.on('exit', (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
      return;
    }
    process.exit(code == null ? 1 : code);
  });
}

if (require.main === module) {
  main();
}

module.exports = { resolveListen, splitHostname };
