import { dbConnection } from '../database/connection.js';
import { config } from '../config/env.js';
import { User } from '../models/user.model.js';
import { PasswordService } from '../services/password.service.js';
import { AuditService } from '../services/audit.service.js';

async function bootstrapOwnerCLI(): Promise<void> {
  console.info('====================================================');
  console.info('AutoDesk DMS — First Dealership Owner Setup');
  console.info('Branch: Sultanpur, Uttar Pradesh');
  console.info('====================================================\n');

  try {
    await dbConnection.connect(config.MONGODB_URI);

    const existingAdmin = await User.findOne({ role: 'ADMIN' });
    if (existingAdmin) {
      console.error('❌ Error: An administrator account already exists for this dealership.');
      console.error(`Existing Admin: ${existingAdmin.name} (${existingAdmin.email})`);
      console.error(
        'Subsequent user accounts must be created by the administrator in the management console.\n',
      );
      process.exit(1);
    }

    // Read from CLI arguments or environment defaults
    const args = process.argv.slice(2);
    const getArg = (flag: string) => {
      const idx = args.indexOf(flag);
      return idx !== -1 && args[idx + 1] ? args[idx + 1] : undefined;
    };

    const name = getArg('--name') || process.env.BOOTSTRAP_OWNER_NAME || 'Dealership Owner';
    const email = (
      getArg('--email') ||
      process.env.BOOTSTRAP_OWNER_EMAIL ||
      'owner@autodesk-sultanpur.in'
    ).toLowerCase();
    const phone = getArg('--phone') || process.env.BOOTSTRAP_OWNER_PHONE || '9876543210';
    const password =
      getArg('--password') || process.env.BOOTSTRAP_OWNER_PASSWORD || 'AutoDesk@Sultanpur2026!';
    const branch = getArg('--branch') || process.env.BOOTSTRAP_OWNER_BRANCH || 'Sultanpur Central';

    console.info(`Creating First Owner:`);
    console.info(`- Name:   ${name}`);
    console.info(`- Email:  ${email}`);
    console.info(`- Phone:  ${phone}`);
    console.info(`- Role:   ADMIN`);
    console.info(`- Branch: ${branch}\n`);

    const passwordHash = await PasswordService.hashPassword(password);

    const owner = await User.create({
      name,
      email,
      phone,
      passwordHash,
      role: 'ADMIN',
      status: 'ACTIVE',
      branch,
    });

    await AuditService.record({
      action: 'OWNER_BOOTSTRAP',
      performedByUserId: owner._id.toString(),
      targetEntity: 'User',
      targetEntityId: owner._id.toString(),
      metadata: { method: 'CLI_BOOTSTRAP', email },
    });

    console.info('✅ First Dealership Owner initialized successfully!');
    console.info(`Account ID: ${owner._id.toString()}`);
    console.info('You can now log in via the AutoDesk web application or API.\n');

    await dbConnection.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('❌ Bootstrap failed:', error instanceof Error ? error.message : String(error));
    await dbConnection.disconnect().catch(() => {});
    process.exit(1);
  }
}

bootstrapOwnerCLI();
