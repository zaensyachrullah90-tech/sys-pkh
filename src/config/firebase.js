import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getDatabase } from "firebase/database";
import { getStorage } from "firebase/storage";
import { getAnalytics, isSupported } from "firebase/analytics";

const firebaseConfig = {
  apiKey: "AIzaSyDfwKDVRlD6cNEHiUKPRTtdpdtViW1oSgA",
  authDomain: "pkh-tapin.firebaseapp.com",
  databaseURL: "https://pkh-tapin-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "pkh-tapin",
  storageBucket: "pkh-tapin.firebasestorage.app",
  messagingSenderId: "647888686405",
  appId: "1:647888686405:web:eeb51f650bb32f0c11022c",
  measurementId: "G-EPHP49FVBB",
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getDatabase(app, firebaseConfig.databaseURL);
export const storage = getStorage(app);
export const isFirebaseDbConfigured = Boolean(firebaseConfig.databaseURL);

// Analytics hanya diaktifkan di browser yang mendukung
export const analyticsPromise =
  typeof window !== "undefined"
    ? isSupported().then((ok) => (ok ? getAnalytics(app) : null)).catch(() => null)
    : Promise.resolve(null);

export default app;