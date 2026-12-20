import { lazy, Suspense } from 'react';
import { useStore } from './state/store';
import { EMBED } from './lib/env';
import { Viewer } from './scene/Viewer';
import { Panel } from './components/Panel';
import { InquiryDialog } from './components/InquiryDialog';
import { ThanksView } from './components/ThanksView';

const ArDialog = lazy(() => import('./ar/ArDialog'));
const PhotoDialog = lazy(() => import('./photo/PhotoDialog'));

export function App() {
  const view = useStore((s) => s.view);
  const toast = useStore((s) => s.toast);
  const arOpen = useStore((s) => s.arOpen);
  const photoOpen = useStore((s) => s.photoOpen);
  return (
    <div className={`app${EMBED ? ' app--embed' : ''}`}>
      <Viewer />
      <Panel />
      {view === 'inquiry' && <InquiryDialog />}
      {view === 'thanks' && <ThanksView />}
      <Suspense fallback={null}>
        {arOpen && <ArDialog />}
        {photoOpen && <PhotoDialog />}
      </Suspense>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
