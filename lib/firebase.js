import { initializeApp, getApps } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

// Firebase web config is public by design (security comes from firestore.rules
// and Authentication → Authorized domains). Env vars override these if set.
const env = process.env;
const config = {
  apiKey: env.NEXT_PUBLIC_FIREBASE_API_KEY || "AIzaSyAqB8XqE1gLNgJkqOf6dC2nfWn10XneKYQ",
  authDomain: env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "mugface-33f58.firebaseapp.com",
  projectId: env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "mugface-33f58",
  storageBucket: env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "mugface-33f58.firebasestorage.app",
  messagingSenderId: env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "1047044537667",
  appId: env.NEXT_PUBLIC_FIREBASE_APP_ID || "1:1047044537667:web:2fd11eefaaf57ff20f03f6",
};

export const configured = Boolean(config.apiKey && config.projectId);

const app = configured ? (getApps()[0] || initializeApp(config)) : null;
export const auth = app ? getAuth(app) : null;
export const db = app ? getFirestore(app) : null;
export const google = new GoogleAuthProvider();
