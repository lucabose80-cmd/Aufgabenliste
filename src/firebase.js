import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, persistentSingleTabManager } from "firebase/firestore";
import { getMessaging, isSupported } from "firebase/messaging";
import { Capacitor } from "@capacitor/core";

const firebaseConfig = {
  apiKey: "AIzaSyAlC4cf1RU4HdlMTn4wQOBlrMhLM1ZD4qE",
  authDomain: "thabit-tracker.firebaseapp.com",
  projectId: "thabit-tracker",
  storageBucket: "thabit-tracker.firebasestorage.app",
  messagingSenderId: "178691558776",
  appId: "1:178691558776:web:f261d90853d653f52a4c8d",
  measurementId: "G-5LEJG8SYHD"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Firebase Authentication and get a reference to the service
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

const isNativePlatform = (() => {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
})();

// Initialize Cloud Firestore with offline persistence and long polling for problematic networks
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: isNativePlatform
      ? persistentSingleTabManager({ forceOwnership: true })
      : persistentMultipleTabManager(),
  }),
  experimentalForceLongPolling: true
});

// Initialize Firebase Cloud Messaging
export let messaging = null;
isSupported().then((supported) => {
  if (supported) {
    messaging = getMessaging(app);
  }
}).catch(console.error);

// Fire-and-forget wrapper for Firestore mutations when persistentLocalCache is enabled:
// Writes go synchronously to IndexedDB and trigger onSnapshot immediately, whereas the
// returned Promise only resolves once the server ACKs when online.
export const commitFirestoreWrite = (promise) => {
  if (promise && typeof promise.catch === 'function') {
    promise.catch((err) => console.warn('Firestore offline/background write warning:', err));
  }
};


