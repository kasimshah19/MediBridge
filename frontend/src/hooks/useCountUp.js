import { useState, useEffect } from 'react';
import { useReducedMotion } from 'framer-motion';

/**
 * Custom hook for smooth count-up number animation.
 */
export function useCountUp(targetNumber = 0, durationMs = 1500) {
  const reducedMotion = useReducedMotion();
  const target = parseInt(targetNumber, 10) || 0;
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (reducedMotion) return;
    let start = 0;
    const end = parseInt(targetNumber, 10) || 0;
    if (end === 0) {
      setCount(0);
      return;
    }

    const frameRate = 1000 / 60;
    const totalFrames = Math.round(durationMs / frameRate);
    const increment = end / totalFrames;

    let currentFrame = 0;
    const timer = setInterval(() => {
      currentFrame++;
      start += increment;
      if (currentFrame >= totalFrames) {
        clearInterval(timer);
        setCount(end);
      } else {
        setCount(Math.floor(start));
      }
    }, frameRate);

    return () => clearInterval(timer);
  }, [targetNumber, durationMs, reducedMotion]);

  return reducedMotion ? target : count;
}

export default useCountUp;

