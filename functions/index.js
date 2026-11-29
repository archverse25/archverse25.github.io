const { createHash } = require('node:crypto');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { defineJsonSecret } = require('firebase-functions/params');
const { warn } = require('firebase-functions/logger');
const webpush = require('web-push');

initializeApp();
const db = getFirestore();
const origin = 'https://archverse25.github.io';
const pushSecret = defineJsonSecret('MONITA_WEB_PUSH');
const devices = db.collection('pushDevices');
const options = { region: 'us-central1', secrets: [pushSecret], maxInstances: 5 };

function validSubscription(sub) {
  if (typeof sub?.endpoint !== 'string' || sub.endpoint.length > 2048) return false;
  try {
    const url = new URL(sub.endpoint);
    const host = url.hostname;
    if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash) return false;
    if (host !== 'fcm.googleapis.com' && host !== 'updates.push.services.mozilla.com'
        && !host.endsWith('.push.apple.com') && !host.endsWith('.notify.windows.com')) return false;
    if (typeof sub.keys?.p256dh !== 'string' || typeof sub.keys?.auth !== 'string') return false;
    return /^[A-Za-z0-9_-]{87}$/.test(sub.keys.p256dh) && /^[A-Za-z0-9_-]{22}$/.test(sub.keys.auth);
  } catch {
    return false;
  }
}

exports.monitaPushRegistration = onCall({ ...options, cors: [origin] }, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  const { action, subscription } = request.data || {};
  if (action === 'key') return { publicKey: pushSecret.value().publicKey };
  if (!['subscribe', 'unsubscribe'].includes(action) || !validSubscription(subscription)) {
    throw new HttpsError('invalid-argument', 'Invalid push subscription.');
  }

  const endpoint = subscription.endpoint;
  const key = createHash('sha256').update(endpoint).digest('hex');
  const device = devices.doc(key);
  if (action === 'unsubscribe') {
    await db.runTransaction(async (transaction) => {
      const existing = await transaction.get(device);
      if (existing.get('uid') === uid) transaction.delete(device);
    });
    return {};
  }

  await db.runTransaction(async (transaction) => {
    const profile = await transaction.get(db.collection('users').doc(uid));
    if (!profile.exists) throw new HttpsError('failed-precondition', 'Complete registration first.');
    transaction.set(device, {
      uid,
      subscription: { endpoint, keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth } },
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
  return {};
});

async function deliver(message, recipient) {
  const query = recipient === 'all' ? devices : devices.where('uid', '==', recipient);
  const found = await query.get();
  const payload = JSON.stringify(message);
  const vapidDetails = pushSecret.value();
  for (let i = 0; i < found.docs.length; i += 30) {
    const batch = found.docs.slice(i, i + 30);
    const uids = [...new Set(batch.map((device) => device.get('uid')))];
    const profiles = await db.getAll(...uids.map((uid) => db.collection('users').doc(uid)));
    const members = new Set(profiles.filter((profile) => profile.exists).map((profile) => profile.id));
    await Promise.all(batch.map(async (device) => {
      const subscription = device.get('subscription');
      if (!members.has(device.get('uid')) || !validSubscription(subscription)) return;
      try {
        await webpush.sendNotification(subscription, payload, { vapidDetails, TTL: 3600, timeout: 8000 });
      } catch (error) {
        if (error.statusCode === 404 || error.statusCode === 410) {
          try {
            await device.ref.delete({ lastUpdateTime: device.updateTime });
          } catch (cleanupError) {
            warn('Could not remove expired push subscription', { code: cleanupError.code });
          }
        } else {
          warn('Push delivery failed', { status: error.statusCode || null });
        }
      }
    }));
  }
}

function fresh(snapshot) {
  return snapshot.exists && snapshot.createTime && Date.now() - snapshot.createTime.toMillis() < 3600000;
}

exports.monitaPushNotice = onDocumentCreated({ ...options, document: 'notifications/{id}' }, async (event) => {
  if (!event.data || !fresh(event.data)) return;
  const to = event.data.get('to');
  if (typeof to !== 'string' || !to) return;
  await deliver({ tab: 'notifications', tag: 'notice-' + event.params.id }, to);
});

exports.monitaPushLetter = onDocumentCreated({ ...options, document: 'letters/{id}' }, async (event) => {
  if (!event.data || !fresh(event.data)) return;
  const { t, dir, k } = event.data.data();
  if (typeof t !== 'string' || !t || t.includes('/') || !['up', 'down'].includes(dir)) return;
  const config = await db.collection('config').doc('main').get();
  if (config.get('state') !== 'active') return;
  const assignments = db.collection('assignments');
  const links = await assignments.where('target', '==', t).get();
  const link = dir === 'up' && k === '' && links.size === 1
    ? links.docs[0]
    : links.docs.find((assignment) => typeof k === 'string' && k && assignment.get('k') === k);
  if (!link) return;
  const recipient = dir === 'down' ? t : link.id;
  await deliver({ tab: 'home', tag: 'letter-' + event.params.id }, recipient);
});
