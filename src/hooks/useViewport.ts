import { useEffect, useState } from 'react';
import { viewportSize } from '../core/windows/geometry';

export function useViewport() {
  const [size, setSize] = useState(viewportSize);
  useEffect(() => {
    const onResize = () => setSize(viewportSize());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return size;
}
