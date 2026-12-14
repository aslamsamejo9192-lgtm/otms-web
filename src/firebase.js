import { initializeApp } from 'firebase/app';
import { getFirestore, collection, getDocs, doc, getDoc, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';
import { getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, onAuthStateChanged, sendPasswordResetEmail } from 'firebase/auth';
import { FIREBASE_CONFIG, FIRESTORE_DB_ID } from '../lib/config.js';

const app = initializeApp(FIREBASE_CONFIG);
export const db = getFirestore(app, FIRESTORE_DB_ID);
export const auth = getAuth(app);
export { collection, getDocs, doc, getDoc, setDoc, updateDoc, deleteDoc, signInWithEmailAndPassword, signOut, onAuthStateChanged, sendPasswordResetEmail };
export const ADMIN_EMAILS = ['aslamsamejo45@gmail.com', 'aslamsamejo9192@gmail.com'];
export const teacherDocId = email => 'otms-teacher-' + String(email).toLowerCase().replace(/[^a-z0-9]+/g, '-');

// Create a teacher Auth account on a secondary app instance so the admin
// stays signed in on the main app.
export async function createTeacherAccount(email, password) {
  const secondary = initializeApp(FIREBASE_CONFIG, 'otms-secondary-' + Date.now());
  const secondaryAuth = getAuth(secondary);
  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
    await signOut(secondaryAuth);
    return cred.user.uid;
  } finally {
    // secondary app instance is left to be garbage-collected with the page
  }
}
