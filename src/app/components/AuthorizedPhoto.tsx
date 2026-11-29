import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { refreshSignedPhotoUrl, usePhotoUrl } from '../services/photoService';

interface AuthorizedPhotoProps {
  path: string | null | undefined;
  alt: string;
  className?: string;
  fallback?: ReactNode;
}

export function AuthorizedPhoto({ path, alt, className, fallback = null }: AuthorizedPhotoProps) {
  const url = usePhotoUrl(path);
  const [refreshed, setRefreshed] = useState<{ path: string; url: string | null } | null>(null);
  // Only one refresh per path, so a photo that keeps failing cannot loop.
  const retriedPath = useRef<string | null>(null);

  useEffect(() => {
    retriedPath.current = null;
  }, [path]);

  const currentUrl = refreshed && refreshed.path === path ? refreshed.url : url;

  const handleError = () => {
    if (!path || retriedPath.current === path) return;
    retriedPath.current = path;
    refreshSignedPhotoUrl(path).then((fresh) => setRefreshed({ path, url: fresh }));
  };

  if (!currentUrl) return <>{fallback}</>;
  return <img src={currentUrl} alt={alt} className={className} onError={handleError} />;
}
