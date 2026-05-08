import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: "AIzaSyAyev__sod4mJPoGN77YYSzJK07YcxYD-w",
  authDomain: "event-donation-connect-a3436.firebaseapp.com",
  projectId: "event-donation-connect-a3436",
  storageBucket: "event-donation-connect-a3436.firebasestorage.app",
  messagingSenderId: "845645095167",
  appId: "1:845645095167:web:46e0f81d626f9f4af12cca",
  measurementId: "G-MHTCFEN52L"
};

const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);

export { app, analytics, auth, db, storage };
