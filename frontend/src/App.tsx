import { useState } from 'react';
import { ConfirmProvider, ToastProvider } from './components/ui';
import Dashboard from './views/Dashboard';
import SiteShell from './views/SiteShell';

export default function App() {
  const [siteId, setSiteId] = useState<string | null>(null);
  const [publishOnOpen, setPublishOnOpen] = useState(false);
  return (
    <ToastProvider>
      <ConfirmProvider>
        {siteId
          ? <SiteShell siteId={siteId} onExit={() => setSiteId(null)} openPublish={publishOnOpen} onPublishOpened={() => setPublishOnOpen(false)} />
          : <Dashboard onOpen={(id, publish) => { setPublishOnOpen(!!publish); setSiteId(id); }} />}
      </ConfirmProvider>
    </ToastProvider>
  );
}
