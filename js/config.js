// Firebase төслийн тохиргоо (нууц биш — хамгаалалтыг firestore.rules хийдэг).
export const firebaseConfig = {
  apiKey: 'AIzaSyBqonkwckNhSyXAWuLb3dkzcnhxIT-7zng',
  // Нэвтрэлтийн туслах файлууд манай домэйн дээр (/__/auth/) байрладаг тул iPhone-д гацахгүй.
  authDomain: location.hostname === 'archverse25.github.io' ? 'archverse25.github.io' : 'monitarxi.firebaseapp.com',
  projectId: 'monitarxi',
  storageBucket: 'monitarxi.firebasestorage.app',
  messagingSenderId: '384035911103',
  appId: '1:384035911103:web:ece946b4f004b46256dd0a',
};
