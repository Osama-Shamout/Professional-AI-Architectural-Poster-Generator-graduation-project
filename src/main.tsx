import { createRoot } from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import './styles.css';
import './home.css';
import './motion.css';
import { startPointerFx } from './lib/pointerfx';

startPointerFx();

if (import.meta.env.DEV) import('./dev/snap');

createRoot(document.getElementById('root')!).render(<ErrorBoundary><App /></ErrorBoundary>);
