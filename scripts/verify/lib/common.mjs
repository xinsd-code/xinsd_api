// 验证脚本共用：地址与输出目录、管理会话、本机 Docker 里的 MySQL/Redis 访问、隔离性校验、Playwright 加载。
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

/** 隔离库名：冒烟与清理只允许作用于连着它的后端进程（见 assertIsolated），Docker 直连的 SQL 也只落在它里面 */
export const VERIFY_DB = process.env.VERIFY_DB || 'apiforge_verify';
export const BASE = process.env.BASE || 'http://127.0.0.1:8082';
export const WEB = process.env.WEB || 'http://127.0.0.1:3000';
export const PW = process.env.VERIFY_PASSWORD || '';
/** 结果 JSON、截图、日志都落在仓库之外（与同目录 shell 脚本的默认目录一致） */
export const OUT = process.env.VERIFY_OUT || '/tmp/apiforge-verify';
mkdirSync(OUT, { recursive: true });

export const sh = (cmd) => execSync(cmd, { encoding: 'utf8' }).trim();
// 容器名随本机 Docker 而变，可用 MYSQL_CONTAINER / REDIS_CONTAINER 覆盖；账号口令是本机开发默认值
const MYSQL_CLI = `docker exec ${process.env.MYSQL_CONTAINER || 'my-mysql'} mysql -uroot -proot`;
export const mysql = (sql) => sh(`${MYSQL_CLI} -N -B ${VERIFY_DB} -e "${sql}" 2>/dev/null`);
export const redis = (...a) => sh(`docker exec ${process.env.REDIS_CONTAINER || 'redis'} redis-cli ${a.join(' ')}`);

/** 管理接口调用：cookie 带会话、key 带 api-forge-key、body 传对象或字符串 */
export async function request(method, path, opt = {}) {
  const h = { ...(opt.headers || {}) };
  if (opt.cookie) h.Cookie = opt.cookie;
  if (opt.key) h['api-forge-key'] = opt.key;
  let body;
  if (opt.body !== undefined) { body = typeof opt.body === 'string' ? opt.body : JSON.stringify(opt.body); h['Content-Type'] = h['Content-Type'] || 'application/json'; }
  const t0 = Date.now();
  const res = await fetch(BASE + path, { method, headers: h, body, redirect: 'manual' });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch { /* 非 JSON */ }
  return { status: res.status, text, json, ms: Date.now() - t0, headers: res.headers };
}

/** 管理会话：匿名模式由 /api/auth/init 自动签发，口令模式用 VERIFY_PASSWORD 登录；返回会话 Cookie 串 */
export async function login() {
  const res = await request(PW ? 'POST' : 'GET', PW ? '/api/auth/login' : '/api/auth/init', PW ? { body: { password: PW } } : {});
  const cookie = res.headers.getSetCookie().find((c) => c.startsWith('xinsd-api-session='));
  if (!cookie) throw new Error(`未拿到会话 Cookie（HTTP ${res.status} ${res.text.slice(0, 80)}）${PW ? '' : '：后端启用了口令时请传 VERIFY_PASSWORD'}`);
  return cookie.split(';')[0];
}

/** 冒烟与清理会批量写入并删除数据：动手前确认 BASE 端口上的后端进程连的是隔离库，否则中止（本机进程的环境变量经 ps 可见） */
export function assertIsolated() {
  const port = new URL(BASE).port || '80';
  // lsof 没有匹配时退出码是 1：这种「没找到」是正常结果，按端口上没有监听进程处理
  let pids = [];
  try { pids = execSync(`lsof -nP -tiTCP:${port} -sTCP:LISTEN`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n').filter(Boolean); } catch { pids = []; }
  const urls = pids.map((pid) => (sh(`ps eww -p ${pid}`).match(/MYSQL_URL=(\S+)/) || [])[1] || '');
  if (!urls.some((u) => new RegExp(`/${VERIFY_DB}(\\?|$)`).test(u))) {
    throw new Error(`中止：${BASE}（端口 ${port}）上的后端不是连隔离库 ${VERIFY_DB} 的实例${pids.length ? `，它连的是 ${urls.filter(Boolean).join(' ') || '未通过 MYSQL_URL 配置的库'}` : '，端口上没有监听进程'}。请用 scripts/verify/start-backend.sh 启动隔离后端`);
  }
}

/** 前端巡检不算作页面错误的控制台 error：Next 开发模式的固有输出 */
export const CONSOLE_NOISE = /React DevTools|\[HMR\]|Fast Refresh|\[Fast Refresh\]|favicon|Download the React DevTools/i;

/** 前端工程没有把 Playwright 声明为依赖：默认 require('playwright')，或用 PLAYWRIGHT_MODULE 指向一个已安装的包目录 */
export function loadPlaywright() {
  const require = createRequire(import.meta.url);
  return require(process.env.PLAYWRIGHT_MODULE || 'playwright');
}
