// Identity Engine: Firestore rules give every registry Superuser of this site admin reads,
// and nothing to unverified or unlisted accounts. Emulator only (demo project), never production.
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { collection, getDocs } from 'firebase/firestore';

const People = createRequire(import.meta.url)('../../shared/identity/people.v1.js');
const SITE = 'ya', PROBE = 'invite_links';

test('registry Superusers pass bootstrapAdmin; unverified and unlisted accounts do not', async () => {
  const env = await initializeTestEnvironment({ projectId: 'demo-identity-' + SITE, firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
  try {
    const read = (email, verified = true) => getDocs(collection(env.authenticatedContext('u-' + email, { email, email_verified: verified }).firestore(), PROBE));
    const supers = People.superusers(SITE);
    if (!supers.length) throw new Error('registry has no Superuser for ' + SITE);
    for (const email of supers) {
      await assertSucceeds(read(email));
      await assertSucceeds(read(email.toUpperCase()));
      await assertFails(read(email, false));
    }
    await assertFails(read('stranger@example.test'));
    await assertFails(getDocs(collection(env.unauthenticatedContext().firestore(), PROBE)));
  } finally { await env.cleanup(); }
});
