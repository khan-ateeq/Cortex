import React from 'react';
import { createRoot } from 'react-dom/client';
import '../src/ui/styles.css';
import { ZehenApp } from '../src/ui/App';
import { ArtifactBackend } from './backend';

const backend = new ArtifactBackend();
createRoot(document.getElementById('root')!).render(<ZehenApp backend={backend} />);
