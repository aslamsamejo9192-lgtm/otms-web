import { initializeApp } from 'firebase/app';
import { getFirestore, collection, getDocs, doc, getDoc, updateDoc, deleteDoc } from 'firebase/firestore';
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, sendPasswordResetEmail } from 'firebase/auth';
import { FIREBASE_CONFIG, FIRESTORE_DB_ID } from '../lib/config.js';

const app = initializeApp(FIREBASE_CONFIG);
export const db = getFirestore(app, FIRESTORE_DB_ID);
export const auth = getAuth(app);
export { collection, getDocs, doc, getDoc, updateDoc, deleteDoc, signInWithEmailAndPassword, signOut, onAuthStateChanged, sendPasswordResetEmail };
export const ADMIN_EMAILS = ['aslamsamejo45@gmail.com', 'aslamsamejo9192@gmail.com'];
