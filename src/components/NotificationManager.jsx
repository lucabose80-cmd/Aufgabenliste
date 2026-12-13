import { useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { messaging, db, commitFirestoreWrite } from '../firebase';
import { getToken } from 'firebase/messaging';
import { doc, setDoc } from 'firebase/firestore';
import { isNativeAndroid } from '../utils/nativeBridge';

const NotificationManager = () => {
  const { user } = useAuth();

  useEffect(() => {
    const requestPermissionAndGetToken = async () => {
      if (!user || !messaging || isNativeAndroid()) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      try {
        const permission = await Notification.requestPermission();
        if (permission === 'granted') {
          const currentToken = await getToken(messaging, { 
            vapidKey: 'BO7em0OjRyHX89V3Dsu023QZOA_DUoC_FoAt6bzY7mR1oVaHWo3_jnDLzOVA-wG3op4tagAdCi_zw_4pHTMtqic' 
          });
          
          if (currentToken) {
            commitFirestoreWrite(
              setDoc(doc(db, 'users', user.uid), {
                fcmToken: currentToken
              }, { merge: true })
            );
          }
        }
      } catch (err) {
        console.warn('FCM Token übersprungen:', err);
      }
    };

    requestPermissionAndGetToken();
  }, [user]);

  return null;
};

export default NotificationManager;
