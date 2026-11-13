"use client";

import { motion, useReducedMotion } from "motion/react";
import { useEffect } from "react";

// The first render (SSR + hydration) is never animated, so content is visible immediately
// and LCP is not delayed; only client-side navigations get the cinematic entrance.
let hydrated = false;

export default function SiteTemplate({ children }: { children: React.ReactNode }) {
  const reduce = useReducedMotion();
  const animate = hydrated && !reduce;
  useEffect(() => {
    hydrated = true;
  }, []);

  return (
    <>
      {animate && (
        <motion.span
          aria-hidden
          className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[2px] origin-left bg-gradient-to-r from-transparent via-accent to-accent"
          initial={{ scaleX: 0, opacity: 1 }}
          animate={{ scaleX: 1, opacity: 0 }}
          transition={{ scaleX: { duration: 0.7, ease: [0.22, 1, 0.36, 1] }, opacity: { duration: 0.4, delay: 0.6 } }}
        />
      )}
      <motion.div
        initial={animate ? { opacity: 0, y: 24 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
      >
        {children}
      </motion.div>
    </>
  );
}
