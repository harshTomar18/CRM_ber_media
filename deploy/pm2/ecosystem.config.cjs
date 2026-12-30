module.exports = {
  apps: [
    {
      name: 'sales-crm-api',
      cwd: '/var/www/sales-crm/backend',
      script: 'server.js',
      // Keep instances: 1 for Socket.IO until a Redis adapter is configured.
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env_production: {
        NODE_ENV: 'production',
        PORT: 5300,
        TZ: 'UTC',
      },
      out_file: '/var/log/sales-crm/api-out.log',
      error_file: '/var/log/sales-crm/api-error.log',
      merge_logs: true,
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      kill_timeout: 10000,
    },
  ],
};
