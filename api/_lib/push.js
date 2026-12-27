import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

export function isInvalidFcmTokenError(err) {
  const code = err?.code || err?.errorInfo?.code || '';
  if (INVALID_TOKEN_CODES.has(code)) return true;
  const msg = String(err?.message || '');
  return /device unregistered|not registered|invalid registration token|requested entity was not found/i.test(msg);
}

export async function sendPushToUsers(userIds, { title, body }) {
  const db = getFirestore();
  const messaging = getMessaging();
  let sent = 0;
  let cleanedTokens = 0;
  let failed = 0;

  for (const uid of userIds) {
    const userDoc = await db.collection('users').doc(uid).get();
    const fcmToken = userDoc.data()?.fcmToken;
    if (!fcmToken) continue;

    try {
      await messaging.send({
        token: fcmToken,
        notification: { title, body },
        webpush: {
          notification: {
            icon: "https://aufgabenliste-beta.vercel.app/pwa-192x192.png"
          }
        },
        android: {
          priority: "high",
          notification: {
            channelId: "default",
            visibility: "public"
          }
        },
        apns: {
          payload: {
            aps: {
              sound: "default"
            }
          }
        }
      });
      sent++;
    } catch (sendErr) {
      console.error(`FCM error for user ${uid}:`, sendErr?.code || 'unknown', sendErr?.message || sendErr);
      if (isInvalidFcmTokenError(sendErr)) {
        try {
          await userDoc.ref.update({ fcmToken: FieldValue.delete() });
          cleanedTokens++;
        } catch (cleanupErr) {
          console.error(`Failed to delete stale fcmToken for user ${uid}:`, cleanupErr);
          failed++;
        }
      } else {
        failed++;
      }
    }
  }

  return { sent, cleanedTokens, failed };
}
