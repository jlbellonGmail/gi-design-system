#!/usr/bin/env node
// Pilot demo on the LOCAL Supabase stack: seeds it (migrations, bucket, fictitious users with fresh random
// passwords) and starts the dev server with the branding API in Supabase mode.
//   npx supabase start && npm run demo:supabase
import { fork } from 'node:child_process';
import { join } from 'node:path';
import { seed } from './seed.mjs';
import { brandingEnv, root, supabaseStatus } from './status.mjs';

const { users } = await seed();
console.log('Usuarios FICTICIOS (contraseñas también en supabase/.temp/gi-demo-users.json, ignorado por Git):');
for (const u of users) console.log(`  ${u.email.padEnd(36)} ${u.password}   ${u.role} de ${u.tenantId}`);
fork(join(root, 'scripts/dev-server.mjs'), ['--port', process.env.PORT ?? '4173'], { env: { ...process.env, ...brandingEnv(supabaseStatus()) }, stdio: 'inherit' });
