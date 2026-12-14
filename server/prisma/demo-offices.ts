import bcrypt from 'bcrypt';
import { env } from '../src/config/env.js';
import { prisma } from '../src/lib/prisma.js';
import { ensureRoles } from './baseline.js';

async function main() {
  if (env.NODE_ENV === 'production' || !['127.0.0.1','localhost'].includes(new URL(env.DATABASE_URL).hostname)) {
    throw new Error('Demo offices require a local development or test database.');
  }
  const created = await prisma.$transaction(async tx => {
    const { roleMap } = await ensureRoles(tx);
    const accounts = [];
    for (const code of ['DIRECTOR','REGISTRAR'] as const) {
      const email = code.toLowerCase() + '.demo@nitt.edu';
      // Never grant an office appointment to an existing account or reset its password.
      if (await tx.user.findUnique({ where: { email } })) continue;
      const password = 'Nitt@2026';
      const user = await tx.user.create({ data: {
        email, fullName: code === 'DIRECTOR' ? 'Director (Demo)' : 'Registrar (Demo)',
        passwordHash: await bcrypt.hash(password, 12),
      } });
      await tx.userRoleAssignment.create({ data: {
        userId: user.id, roleId: roleMap.get(code)!, scopeType: 'INSTITUTE',
      } });
      accounts.push({email});
    }
    return accounts;
  }, {timeout: 30000});
  for (const account of created) console.log(JSON.stringify(account));
}

main().finally(() => prisma.$disconnect());
