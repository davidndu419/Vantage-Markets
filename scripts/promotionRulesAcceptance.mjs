// Run with firebase emulators:exec --only auth,firestore --project demo-promotions "node scripts/promotionRulesAcceptance.mjs"
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } from 'firebase/auth';
import {
  getFirestore, doc, collection, connectFirestoreEmulator, setDoc, updateDoc, getDocsFromServer,
  getDocFromServer, deleteDoc, serverTimestamp, writeBatch, onSnapshot, query, where,
} from 'firebase/firestore';
import { initializeApp as initializeAdmin, deleteApp as deleteAdmin } from 'firebase-admin/app';
import { getFirestore as adminFirestore } from 'firebase-admin/firestore';
import { createServer as createVite } from 'vite';

const projectId = 'demo-promotions';
const host = process.env.FIRESTORE_EMULATOR_HOST;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
for (const address of [host, authHost]) assert.match(address ?? '', /^127\.0\.0\.1:\d+$/, 'Both local emulators are required');
const adminApp = initializeAdmin({ projectId });
const privileged = adminFirestore(adminApp);
const apps = [];
const run = randomUUID();
const vite = await createVite({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom' });
const { default: handler } = await vite.ssrLoadModule('/api/promotions.ts');
const http = createServer(handler);
await new Promise(resolve => http.listen(0, '127.0.0.1', resolve));
const url = 'http://127.0.0.1:' + http.address().port;
async function client(name, role) {
  const app = initializeApp({ projectId, apiKey: 'fake-api-key' }, name + run);
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', Number(host.split(':')[1]));
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://' + authHost, { disableWarnings: true });
  if (!role) return { db };
  const { user } = await createUserWithEmailAndPassword(auth, name + run + '@example.com', randomUUID());
  await privileged.doc('users/' + user.uid).set({ role, uid: user.uid });
  return { db, uid: user.uid, token: await user.getIdToken() };
}
const denied = promise => assert.rejects(promise, { code: 'permission-denied' });
const stamp = () => ({ updatedAt: serverTimestamp() });
const draft = {
  title: 'Notice', summary: 'Summary', description: 'Full details', image: '', priority: 1,
  active: true, ctaUrl: '', ctaLabel: '', createdAt: serverTimestamp(), ...stamp(),
};
const reference = db => doc(db, 'promotions', run);
const signal = db => doc(db, 'promotionFeed', 'revision');
function batchFor(db) { return writeBatch(db).set(signal(db), stamp()); }
async function feed(account, suffix = '') {
  const items = await allPages(account, suffix);
  const item = items.find(p => p.id === run);
  if (item) assert.deepEqual(Object.keys(item).sort(), ['id','title','summary','description','image','priority','ctaLabel','ctaUrl'].sort());
  return item;
}
async function allPages(account, suffix = '') {
  const items = [];
  let path = suffix;
  do {
    const response = await fetch(url + path, { headers: { Authorization: 'Bearer ' + account.token } });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control'), /no-store/);
    const page = await response.json();
    assert.ok(page.items.length <= 12);
    items.push(...page.items);
    path = page.next ? '?after=' + encodeURIComponent(page.next) : '';
  } while (path);
  return items;
}
let unsubscribe = () => {};
try {
  const admin = await client('manager','admin'), alice = await client('alice','user'), bob = await client('bob','user'), guest = await client('guest');
  const ref = reference(admin.db);
  const modify = fields => batchFor(admin.db).update(ref, { ...fields, ...stamp() }).commit();
  const visibility = async (a,b) => {
    const results = await Promise.all([feed(alice), feed(bob)]);
    assert.deepEqual(results.map(Boolean), [a,b]);
  };
  const signals = [];
  unsubscribe = onSnapshot(signal(alice.db), s => signals.push(s.data()?.updatedAt?.toMillis()));
  async function expectSignal() {
    const until = Date.now() + 5000;
    while (!signals.length && Date.now() < until) await new Promise(r => setTimeout(r, 20));
    assert.ok(signals.length, 'Expected a realtime feed notification');
    signals.shift();
  }
  await expectSignal();
  // Existing promotions predate audience fields and the revision document.
  await privileged.doc('promotions/' + run).set({ ...draft, createdAt: new Date(), updatedAt: new Date() });
  await visibility(true,true);
  await modify({ audience:'all', userIds:[] });
  await expectSignal();
  await visibility(true,true);
  await modify({ audience:'include', userIds:[alice.uid] });
  await expectSignal();
  await visibility(true,false);
  assert.equal(await feed(bob, '?uid=' + alice.uid), undefined);
  for (const account of [alice,bob,guest]) {
    await denied(getDocFromServer(reference(account.db)));
    await denied(getDocsFromServer(query(collection(account.db,'promotions'),where('active','==',true))));
  }
  assert.equal((await fetch(url)).status,401);
  assert.equal((await fetch(url,{headers:{Authorization:'Bearer invalid'}})).status,401);
  assert.ok((await getDocsFromServer(collection(admin.db,'promotions'))).docs.some(d => d.id === run));
  await denied(batchFor(bob.db).set(doc(collection(bob.db,'promotions')),draft).commit());
  await denied(updateDoc(reference(bob.db), { userIds:[bob.uid], ...stamp() }));
  await denied(deleteDoc(reference(bob.db)));
  await denied(setDoc(signal(bob.db),stamp()));
  await denied(getDocFromServer(signal(guest.db)));
  await denied(modify({ userIds:[] }));
  await denied(modify({ ctaUrl:'javascript:void(0)' }));
  await denied(modify({ image:'data:image/svg+xml,<svg/>' }));
  await denied(updateDoc(ref,{userIds:[bob.uid], ...stamp()}));
  await modify({ userIds:[bob.uid] });
  await expectSignal();
  await visibility(false,true);
  await modify({ audience:'exclude', userIds:[bob.uid] });
  await expectSignal();
  await visibility(true,false);
  await modify({ userIds:[] });
  await expectSignal();
  await visibility(true,true);
  await modify({ active:false, audience:'include', userIds:[] });
  await expectSignal();
  await visibility(false,false);
  await denied(modify({ active:true }));
  await modify({ active:true, userIds:[alice.uid,bob.uid] });
  await expectSignal();
  await visibility(true,true);
  await batchFor(admin.db).delete(ref).commit();
  await expectSignal();
  await visibility(false,false);
  await batchFor(admin.db).set(ref,{...draft,audience:'include',userIds:[bob.uid]}).commit();
  await visibility(false,true);
  const batch = batchFor(admin.db);
  const banner = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(220000);
  for (let i = 0; i < 15; i++) {
    batch.set(doc(admin.db,'promotions',run + '-' + i),{...draft, image:banner, audience:'exclude', userIds:[alice.uid]});
  }
  await batch.commit();
  assert.equal((await allPages(bob)).filter(p => p.id.startsWith(run)).length,16);
  assert.equal((await allPages(alice)).filter(p => p.id.startsWith(run)).length,0);
  console.log('Passed legacy, all, included, excluded, retargeting, auth, direct access, privacy, validation and live revision checks.');
} finally {
  unsubscribe();
  await Promise.all(apps.map(deleteApp));
  await deleteAdmin(adminApp);
  await vite.close();
  await new Promise(resolve => http.close(resolve));
}
