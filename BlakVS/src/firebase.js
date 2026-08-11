// Funciones necesarias para iniciar Firebase y habilitar sus servicios.
import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getAuth } from "firebase/auth";

// Datos que identifican el proyecto de BLAKVS dentro de Firebase.
const firebaseConfig = {
  apiKey: "AIzaSyAhAakMxhhZ88H5GaSarTM6WEcIj4BosaI",
  authDomain: "blakvs-optica.firebaseapp.com",
  projectId: "blakvs-optica",
  storageBucket: "blakvs-optica.firebasestorage.app",
  messagingSenderId: "1072647518084",
  appId: "1:1072647518084:web:44babd704b3237b3b24fd1"
};

// Se crea una sola instancia de Firebase para toda la aplicación.
const app = initializeApp(firebaseConfig);

// Firestore se utiliza para guardar clientes, productos, ventas y configuraciones.
export const db = getFirestore(app);

// Authentication controla el inicio de sesión y el cambio de contraseña.
export const auth = getAuth(app);
