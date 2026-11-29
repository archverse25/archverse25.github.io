const endpoint = 'https://us-central1-monitarxi.cloudfunctions.net/monitaPushRegistration';

export function pushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export async function currentPushSubscription() {
  if (!pushSupported()) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return registration ? registration.pushManager.getSubscription() : null;
}

async function callPush(user, data) {
  const token = await user.getIdToken();
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ data }),
  });
  const body = await response.json();
  if (!response.ok || body.error) throw new Error(body.error?.message || 'Push service unavailable.');
  return body.result;
}

function base64Key(key) {
  const padded = key.padEnd(Math.ceil(key.length / 4) * 4, '=').replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
}

export async function enablePush(user) {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Мэдэгдлийн зөвшөөрөл өгөөгүй байна.');
  const { publicKey } = await callPush(user, { action: 'key' });
  await navigator.serviceWorker.register('./sw.js');
  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  const alreadySubscribed = !!subscription;
  if (!subscription) subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true, applicationServerKey: base64Key(publicKey),
  });
  try {
    await callPush(user, { action: 'subscribe', subscription: subscription.toJSON() });
  } catch (error) {
    if (!alreadySubscribed) await subscription.unsubscribe().catch(() => {});
    throw error;
  }
}

export async function disablePush(user) {
  const subscription = await currentPushSubscription();
  if (!subscription) return;
  const data = subscription.toJSON();
  await subscription.unsubscribe();
  // Хэрэглэгч гарсны дараа тухайн төхөөрөмжид мэдэгдэл хүрэхгүй.
  if (user) callPush(user, { action: 'unsubscribe', subscription: data }).catch(() => {});
}
