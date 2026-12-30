/**
 * Explicit secure initial Admin setup script.
 * Usage:
 *   node src/scripts/setupAdmin.js --name "Your Name" --email "admin@example.com" --password "StrongPassword123!"
 * Or via environment variables: ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD.
 */
const bcrypt = require('bcryptjs');
const { connectDB, disconnectDB } = require('../config/db');
const { validateEnv } = require('../config/env');
const User = require('../modules/users/user.model');
const { ROLES } = require('../constants/roles');
const { initializeSystemDefaults } = require('../modules/auth/auth.service');

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith('--')) {
      const key = argv[i].slice(2);
      args[key] = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

async function main() {
  validateEnv();
  const args = parseArgs(process.argv.slice(2));
  const name = (args.name || process.env.ADMIN_NAME || '').trim();
  const email = (args.email || process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = args.password || process.env.ADMIN_PASSWORD || '';

  if (!name || !email || password.length < 8) {
    console.error('Usage: node src/scripts/setupAdmin.js --name "Name" --email "email@domain.com" --password "Min8CharsPassword"');
    process.exit(1);
  }

  await connectDB();
  const existingAdmin = await User.countDocuments({ role: ROLES.ADMIN });
  if (existingAdmin > 0) {
    console.error('Setup aborted: an ADMIN account already exists.');
    await disconnectDB();
    process.exit(1);
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const admin = await User.create({
    name,
    email,
    passwordHash,
    role: ROLES.ADMIN,
    isActive: true,
  });

  await initializeSystemDefaults();
  console.log(`Initial ADMIN created: ${admin.email} (ID: ${admin._id})`);
  await disconnectDB();
}

main().catch(async (err) => {
  console.error('Setup failed:', err.message);
  await disconnectDB();
  process.exit(1);
});
