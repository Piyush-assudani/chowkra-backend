// PM2: `pm2 start ecosystem.config.cjs`
module.exports = {
  apps: [
    {
      name: 'chowkra',
      script: 'src/server.js',
      cwd: __dirname,
      // Rooms live in memory, so this must stay a single process (never cluster mode).
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      restart_delay: 1000,
      max_memory_restart: '800M',
      kill_timeout: 5000,
      env: { NODE_ENV: 'production' },
    },
  ],
};
