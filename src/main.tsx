import { createRoot } from 'react-dom/client';
import App from './App';
import { start } from './store/restaurant';
import './styles.css';
start();
createRoot(document.getElementById('root')!).render(<App />);
