import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App';
import {CustomerAuthProvider} from './context/CustomerAuthContext';
import './index.css';
import './notch.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CustomerAuthProvider>
      <App />
    </CustomerAuthProvider>
  </StrictMode>,
);
