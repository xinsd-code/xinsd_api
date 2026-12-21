const path = require('path');

function listenHost() {
  const password = (process.env.APP_ADMIN_PASSWORD || '').trim();
  if (!password) return '127.0.0.1';
  return process.env.HOSTNAME || '0.0.0.0';
}

module.exports = {
  apps: [
    {
      name: process.env.PM2_APP_NAME || 'xinsd-api',
      cwd: path.join(__dirname),
      script: 'npm',
      args: 'start',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_memory_restart: '1G',
      env: {
        NODE_ENV: process.env.NODE_ENV || 'production',
        PORT: process.env.PORT || '3000',
        HOSTNAME: listenHost(),
        APP_ADMIN_PASSWORD: process.env.APP_ADMIN_PASSWORD || '',
        JAVA_BACKEND_URL: process.env.JAVA_BACKEND_URL || 'http://127.0.0.1:8080',
      },
    },
  ],
};
