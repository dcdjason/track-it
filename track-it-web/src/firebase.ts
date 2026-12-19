import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const authDomain =
  typeof window !== "undefined" && window.location.hostname === "track-it-79d95.web.app"
    ? "track-it-79d95.web.app"
    : "track-it-79d95.firebaseapp.com";

const firebaseConfig = {
  apiKey: "AIzaSyB63v0GXomaFLI0joVExTHxAPn8Iz95YmA",
  authDomain,
  projectId: "track-it-79d95",
  storageBucket: "track-it-79d95.firebasestorage.app",
  messagingSenderId: "600538564008",
  appId: "1:600538564008:web:7ab1dd6fb6761488ec499d"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });
export const db = getFirestore(app);