'use client';
import { useState } from 'react';
import { ZehenApp } from '@/ui/App';
import { ServerBackend } from '@/ui/server-backend';

export default function ClientApp() {
  const [backend] = useState(() => new ServerBackend());
  return <ZehenApp backend={backend} />;
}
