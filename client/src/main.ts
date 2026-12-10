// Client entry point. v1 ships English only (D10), so there's no dictionary to load before the app.
import './styles.css';
import { start } from './app';
import { installTokens } from './ui/tokens';

// the colours first (design tokens, P10-02), so the first paint already has them
installTokens();
start();
