import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App';
import {CustomerAuthProvider} from './context/CustomerAuthContext';
import {installChunkRecovery} from './utils/chunkRecovery';
import './index.css';

// Before anything renders: a deploy that lands while this tab is open leaves the
// old chunk names behind, and this turns that into one automatic reload instead
// of a page that never finishes drawing.
installChunkRecovery();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CustomerAuthProvider>
      <App />
    </CustomerAuthProvider>
  </StrictMode>,
);
