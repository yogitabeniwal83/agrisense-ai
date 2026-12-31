import { useEffect, useState } from 'react';
import { useDiseaseImage } from './hooks';

export function SecureDiseaseImage({ id, alt }: { id: string; alt: string }) {
  const image = useDiseaseImage(id);
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!image.data) return;
    const next = URL.createObjectURL(image.data);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [image.data]);
  if (image.isLoading)
    return <div className="aspect-video animate-pulse rounded-xl bg-slate-100" />;
  if (!url) return <div className="rounded-xl bg-slate-50 p-4 text-sm">Image unavailable</div>;
  return <img src={url} alt={alt} className="max-h-[28rem] w-full rounded-xl object-contain" />;
}
